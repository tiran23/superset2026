import json
import logging

from typing import Any, Optional

from flask import g, Response, request
from flask_appbuilder.api import expose, safe, rison
from flask_login import login_required
from flask_jwt_extended.exceptions import NoAuthorizationError
from marshmallow import ValidationError
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Query, Session, joinedload
from sqlalchemy.sql import and_, not_, or_, func, operators as op

import superset.korus_plugin.custom_models as ka
from superset.views.base_api import BaseSupersetApi
from superset.utils.audit_logger import log_business_event
from superset.user_selectors.services import ExtIntUserRepository
from superset.dashboards.filters import (
    DashboardTitleOrSlugFilter,
    DashboardFavoriteFilter,
)
# from .korus_helper import KorusHelper
from .korus_utils import KorusUtils
from .korus_utils_no_joins import get_product_set_no_joins

from .schemas import (UserCompaniesResponseSchema,
                      CompanyResponseSchema,
                      OrderResponseSchema,
                      OrdersByCompanyUserResponseSchema,
                      order_by_company_user_param_schema,
                      BooksTreeResponseSchema,
                      BookTreeSchema,
                      ChapterInTreeSchema,
                      DashboardInTreeSchema,
                      CompanyPaletteUpsertSchema,
                      CompanyPaletteActiveSchema,
                      MAX_PG_INT4)

from superset import appbuilder, security_manager, db
from ..constants import PRODUCT_SELECTOR_NAME, TARGET_DATASOURCE_COLUMNS_ADV, \
    TARGET_DATASOURCE, DATASOURCE_TYPE, PERIOD_MAPPING_SELECTOR, SELECTOR_DATASOURCES, \
    CUSTOM_PERIOD_SEPARATOR, SOFT_CHARS_ORDER_TABLE
from ..daos.datasource import Datasource, DatasourceDAO
from ..daos.exceptions import DatasourceTypeNotSupportedError, DatasourceNotFound
from ..exceptions import SupersetSecurityException, SupersetException
from ..superset_typing import FlaskResponse
from ..utils.core import DatasourceType
from ..views.base import BaseSupersetView

import simplejson as sjson

logger = logging.getLogger(__name__)


def _is_positive_int(value: Any) -> bool:
    """
    Проверка идентификаторов, пришедших от клиента. Отдельно отсекаем bool:
    в Python True — это 1, и без проверки он прошёл бы как валидный id.
    """
    return isinstance(value, int) and not isinstance(value, bool) and value > 0


def _check_company_access(
    sess: Session,
    company_id: Any,
    user_id: int,
    is_admin: bool,
) -> Optional[tuple[int, str]]:
    if not _is_positive_int(company_id) or company_id > MAX_PG_INT4:
        return (400, "Invalid company_id")
    access_q = sess.query(ka.Company.id).filter(ka.Company.id == company_id)
    if not is_admin:
        access_q = (
            access_q.join(
                ka.assoc_user_company,
                ka.assoc_user_company.c.id_company == ka.Company.id,
            )
            .filter(ka.assoc_user_company.c.id_user == user_id)
        )
    if access_q.first() is None:
        return (404, "Company not found")
    return None


def _format_owner_name(owner: Any) -> str:
    if owner is None:
        return ""
    first_name = (getattr(owner, "first_name", None) or "").strip()
    last_name = (getattr(owner, "last_name", None) or "").strip()
    username = (getattr(owner, "username", None) or "").strip()
    return f"{first_name} {last_name}".strip() or username


def _serialize_palette(
    palette: ka.CompanyColorPalette,
    owner: Any = None,
) -> dict[str, Any]:
    owner_obj = getattr(palette, "owner", None) or owner
    return {
        "id": palette.id,
        "company_id": palette.company_id,
        "owner_id": palette.owner_id,
        "owner_name": _format_owner_name(owner_obj),
        "name": palette.name,
        "colors": list(palette.colors or []),
        "is_shared": bool(palette.is_shared),
        "updated_at": palette.updated_at.isoformat() if palette.updated_at else None,
    }


def _get_session_dialect_name(sess: Session) -> str:
    bind = sess.get_bind()
    return bind.dialect.name if bind is not None else ""


def _upsert_active_palette(
    sess: Session,
    user_id: int,
    company_id: int,
    palette_id: Optional[int],
) -> None:
    if _get_session_dialect_name(sess) == "postgresql":
        stmt = (
            pg_insert(ka.UserCompanyActivePalette)
            .values(
                user_id=user_id,
                company_id=company_id,
                palette_id=palette_id,
            )
            .on_conflict_do_update(
                index_elements=["user_id", "company_id"],
                set_={
                    "palette_id": palette_id,
                    "updated_at": func.now(),
                },
            )
        )
        sess.execute(stmt)
        return

    row = (
        sess.query(ka.UserCompanyActivePalette)
        .filter(
            ka.UserCompanyActivePalette.user_id == user_id,
            ka.UserCompanyActivePalette.company_id == company_id,
        )
        .first()
    )
    if row is None:
        sess.add(
            ka.UserCompanyActivePalette(
                user_id=user_id,
                company_id=company_id,
                palette_id=palette_id,
            )
        )
    else:
        row.palette_id = palette_id
        row.updated_at = func.now()
    sess.flush()


def _get_valid_active_palette_id(
    sess: Session,
    user_id: int,
    company_id: int,
) -> Optional[int]:
    active_row = (
        sess.query(ka.UserCompanyActivePalette)
        .filter(
            ka.UserCompanyActivePalette.user_id == user_id,
            ka.UserCompanyActivePalette.company_id == company_id,
        )
        .first()
    )
    if active_row is None or active_row.palette_id is None:
        return None
    visible = (
        sess.query(ka.CompanyColorPalette.id)
        .filter(
            ka.CompanyColorPalette.id == active_row.palette_id,
            ka.CompanyColorPalette.company_id == company_id,
            or_(
                ka.CompanyColorPalette.owner_id == user_id,
                ka.CompanyColorPalette.is_shared.is_(True),
            ),
        )
        .first()
    )
    return visible[0] if visible is not None else None


books_tree_query_schema = {
    "type": "object",
    "properties": {
        "title_or_slug": {"type": "string"},
        "dashboard_is_favorite": {"type": "boolean"},
        "order_id": {"type": "integer"}
    }
}


class KorusCurrentUserRestApi(BaseSupersetApi):
    resource_name = "me"
    openapi_spec_tag = "Current User"
    openapi_spec_component_schemas = (UserCompaniesResponseSchema,
                                      CompanyResponseSchema,
                                      OrderResponseSchema,
                                      OrdersByCompanyUserResponseSchema,
                                      CompanyPaletteUpsertSchema,
                                      CompanyPaletteActiveSchema)
    apispec_parameter_schemas = {
        "order_by_company_user_param_schema": order_by_company_user_param_schema,
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.ext_int_user_repository = ExtIntUserRepository(db.session)
    
    
    @expose("/companies/", methods=("GET",))
    @safe
    def get_my_companies(self) -> Response:
        """Get the user companies corresponding to the agent making the request.
        ---
        get:
          summary: Get the user companies
          description: >-
            Gets the user companies corresponding to the agent making the request,
            or returns a 401 error if the user is unauthenticated.
          parameters:
            - in: query
              name: s
              required: false
              type: string
              default: ""
            - in: query
              name: favorites_only
              required: false
              type: boolean
              default: false
          responses:
            200:
              description: The user companies
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      result:
                        $ref: '#/components/schemas/UserCompaniesResponseSchema'
            401:
              $ref: '#/components/responses/401'
        """
        try:
            if g.user is None or g.user.is_anonymous:
                return self.response_401()
        except NoAuthorizationError:
            return self.response_401()
        roles: list[str] = [r.name for r in security_manager.get_user_roles()]
        user_id: int = g.user.id
        search: str
        if 's' in request.args.keys():
            search= request.args.get('s')
        else:
            search = ''
        favorites_only: bool = request.args.get('favorites_only', '').lower() in ('true', '1')

        sess: Session = appbuilder.get_session
        try:
            fav = ka.assoc_user_f_company
            is_favorite = fav.c.id_user.isnot(None).label("is_favorite")
            query: Query
            if 'Admin' in roles:
                query = (
                    sess.query(ka.Company.id, ka.Company.name, is_favorite)
                        .outerjoin(fav, and_(fav.c.id_company == ka.Company.id,
                                             fav.c.id_user == user_id))
                        .order_by(ka.Company.name)
                )
            else:
                query = (
                    sess.query(ka.Company.id, ka.Company.name, is_favorite)
                        .join(ka.assoc_user_company,
                              ka.assoc_user_company.c.id_company == ka.Company.id)
                        .outerjoin(fav, and_(fav.c.id_company == ka.Company.id,
                                             fav.c.id_user == user_id))
                        .filter(ka.assoc_user_company.c.id_user == user_id)
                        .order_by(ka.Company.name)
                )
            companies_with_orders = (
                sess.query(ka.Order.id_company)
                .distinct()
            )
            query = query.filter(ka.Company.id.in_(companies_with_orders))

            if favorites_only:
                query = query.filter(fav.c.id_user.isnot(None))

            if search != '':
                query = query.filter(
                    func.position(
                        op.op(func.upper(search), 'IN', func.upper(ka.Company.name))
                    ) > 0
                )

            # w = query.statement.compile(
            #     dialect=appbuilder.get_session.bind.dialect,
            #      compile_kwargs={"literal_binds": True}
            # )
            # logger.warning(str(w))
            res = query.all()
            companies = [{'id': row.id, 'name': row.name,
                          'is_favorite': row.is_favorite} for row in res]
            ret = UserCompaniesResponseSchema().dump({'user_id': user_id,
                                                      'companies': companies})
            sess.commit()
            return self.response(200, result=ret)
        except Exception:
            sess.rollback()
            raise


    @expose("/orders/", methods=("GET",))
    @safe
    @rison(order_by_company_user_param_schema)
    def get_my_orders(self, **kwargs: Any) -> Response:
        """Get the user orders corresponding to the agent making the request and chosen
            company. Optionally filter by dashboard_id to get only orders where the
            dashboard is available.
        ---
        get:
          summary: Get orders by company and user
          description: >-
            Get orders by chosen company for current user.
            If dashboard_id is provided, returns only orders where the specified
            dashboard is available (through special or basic order links).
          parameters:
            - in: query
              name: q
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/order_by_company_user_param_schema'
          responses:
            200:
              description: The user orders by company
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      result:
                        $ref: '#/components/schemas/OrdersByCompanyUserResponseSchema'
            401:
              $ref: '#/components/responses/401'
        """
        try:
            if g.user is None or g.user.is_anonymous:
                return self.response_401()
        except NoAuthorizationError:
            return self.response_401()
        kwargs['rison'].setdefault('s', '')
        company_id: int = kwargs['rison']['company_id']
        dashboard_id: int | None = kwargs['rison'].get('dashboard_id')
        search: str = kwargs['rison']['s']
        favorites_only: bool = bool(kwargs['rison'].get('favorites_only', False))
        roles: list[str] = [r.name for r in security_manager.get_user_roles()]
        user_id: int = g.user.id

        sess: Session = appbuilder.get_session
        try:
            fav = ka.assoc_user_f_order
            is_favorite = fav.c.id_user.isnot(None).label("is_favorite")
            query: Query
            if 'Admin' in roles:
                query = (
                    sess.query(ka.Order.id, ka.Order.name,
                               not_(ka.Order.is_actual).label("on_hold"),
                               is_favorite)
                        .outerjoin(fav, and_(fav.c.id_order == ka.Order.id,
                                             fav.c.id_user == user_id))
                        .filter(ka.Order.id_company == company_id)
                        .order_by(not_(ka.Order.is_actual), ka.Order.name)
                )
            else:
                """
                Если пользователь внешний, то не показываем ему ордера «on_hold»
                """
                query = (
                    sess.query(ka.Order.id, ka.Order.name,
                               not_(ka.Order.is_actual).label("on_hold"),
                               is_favorite)
                        .join(ka.assoc_user_company, ka.Order.id_company ==
                              ka.assoc_user_company.c.id_company)
                        .join(ka.ExtIntUser, ka.ExtIntUser.id == user_id,
                              isouter=True)
                        .outerjoin(fav, and_(fav.c.id_order == ka.Order.id,
                                             fav.c.id_user == user_id))
                        .filter(ka.assoc_user_company.c.id_user == user_id,
                                ka.assoc_user_company.c.id_company == company_id,
                                or_(not_(func.coalesce(ka.ExtIntUser.is_external, True)),
                                    ka.Order.is_actual
                                ))
                    .order_by(not_(ka.Order.is_actual), ka.Order.name)
                )
            if favorites_only:
                query = query.filter(fav.c.id_user.isnot(None))

            if search != '':
                query = query.filter(
                    func.position(
                        op.op(func.upper(search), 'IN', func.upper(ka.Order.name))
                    ) > 0
                )
            if dashboard_id is not None:
                # Спец. ордера: Dashboard → Chapter → Order
                special_order_ids = (
                    sess.query(ka.assoc_chapter_order.c.id_order)
                    .join(ka.lnk_chapter_dashboard,
                          ka.lnk_chapter_dashboard.c.id_chapter == ka.assoc_chapter_order.c.id_chapter)
                    .filter(
                        ka.assoc_chapter_order.c.enabled == True,
                        ka.lnk_chapter_dashboard.c.id_dashboard == dashboard_id,
                    )
                    .distinct()
                )
                # Базовые ордера: Dashboard → Order (прямая связь)
                basic_order_ids = (
                    sess.query(ka.assoc_dashboard_order.c.id_order)
                    .filter(ka.assoc_dashboard_order.c.id_dashboard == dashboard_id)
                    .distinct()
                )
                order_ids_with_dashboard = special_order_ids.union(basic_order_ids)
                query = query.filter(ka.Order.id.in_(order_ids_with_dashboard))
            orders = query.all()
            orders_list: list = [{'id': row.id, 'name': row.name,
                             'on_hold': row.on_hold,
                             'is_favorite': row.is_favorite} for row in orders]
            ret = OrdersByCompanyUserResponseSchema().dump(
                {'user_id': user_id,
                 'company_id': company_id,
                 'orders': orders_list})
            ret['dashboard_id_filter'] = dashboard_id
            # logger.warning(orders)
            sess.commit()
            return self.response(200, result=ret)
        except Exception:
            sess.rollback()
            raise

    @expose("/is_external/", methods=("GET",))
    @safe
    def get_is_external(self) -> Response:
        """Get whether the current user is external.
        ---
        get:
          summary: Get external flag for current user
          description: >-
            Returns a boolean flag indicating whether the authenticated user is external.
            Returns 401 if unauthenticated.
          responses:
            200:
              description: External flag for current user
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      is_external:
                        type: boolean
            401:
              $ref: '#/components/responses/401'
        """
        try:
            if g.user is None or g.user.is_anonymous:
                return self.response_401()
        except NoAuthorizationError:
            return self.response_401()

        ext_user = self.ext_int_user_repository.get_by_id(g.user.id)
        is_external = True if ext_user is None else ext_user.is_external

        return self.response(200, result={"is_external": is_external})

    @expose("/companies/<int:company_id>/favorite/", methods=("POST", "DELETE"))
    @safe
    def company_favorite(self, company_id: int) -> Response:
        """Mark or unmark a company as favorite for the current user.
        ---
        post:
          summary: Add company to the current user favorites
          parameters:
            - in: path
              name: company_id
              required: true
              schema:
                type: integer
          responses:
            200:
              description: Favorite state after the change
            401:
              $ref: '#/components/responses/401'
            404:
              $ref: '#/components/responses/404'
        delete:
          summary: Remove company from the current user favorites
          parameters:
            - in: path
              name: company_id
              required: true
              schema:
                type: integer
          responses:
            200:
              description: Favorite state after the change
            401:
              $ref: '#/components/responses/401'
            404:
              $ref: '#/components/responses/404'
        """
        try:
            if g.user is None or g.user.is_anonymous:
                return self.response_401()
        except NoAuthorizationError:
            return self.response_401()
        roles: list[str] = [r.name for r in security_manager.get_user_roles()]
        user_id: int = g.user.id

        sess: Session = appbuilder.get_session
        try:
            # компания должна существовать и быть доступной пользователю
            access_q = sess.query(ka.Company.id).filter(ka.Company.id == company_id)
            if 'Admin' not in roles:
                access_q = (
                    access_q.join(ka.assoc_user_company,
                                  ka.assoc_user_company.c.id_company == ka.Company.id)
                            .filter(ka.assoc_user_company.c.id_user == user_id)
                )
            if access_q.first() is None:
                return self.response_404()

            if request.method == "POST":
                stmt = (pg_insert(ka.assoc_user_f_company)
                        .values(id_user=user_id, id_company=company_id)
                        .on_conflict_do_nothing())
            else:
                stmt = ka.assoc_user_f_company.delete().where(
                    and_(ka.assoc_user_f_company.c.id_user == user_id,
                         ka.assoc_user_f_company.c.id_company == company_id))
            sess.execute(stmt)
            sess.commit()
            return self.response(200, result={
                'id': company_id,
                'is_favorite': request.method == "POST"})
        except Exception:
            sess.rollback()
            raise

    @expose("/orders/<int:order_id>/favorite/", methods=("POST", "DELETE"))
    @safe
    def order_favorite(self, order_id: int) -> Response:
        """Mark or unmark an order as favorite for the current user.
        ---
        post:
          summary: Add order to the current user favorites
          parameters:
            - in: path
              name: order_id
              required: true
              schema:
                type: integer
          responses:
            200:
              description: Favorite state after the change
            401:
              $ref: '#/components/responses/401'
            404:
              $ref: '#/components/responses/404'
        delete:
          summary: Remove order from the current user favorites
          parameters:
            - in: path
              name: order_id
              required: true
              schema:
                type: integer
          responses:
            200:
              description: Favorite state after the change
            401:
              $ref: '#/components/responses/401'
            404:
              $ref: '#/components/responses/404'
        """
        try:
            if g.user is None or g.user.is_anonymous:
                return self.response_401()
        except NoAuthorizationError:
            return self.response_401()
        roles: list[str] = [r.name for r in security_manager.get_user_roles()]
        user_id: int = g.user.id

        sess: Session = appbuilder.get_session
        try:
            # ордер должен существовать и быть доступным пользователю
            # (через компании юзера; для админа — только существование)
            access_q = sess.query(ka.Order.id).filter(ka.Order.id == order_id)
            if 'Admin' not in roles:
                access_q = (
                    access_q.join(ka.assoc_user_company,
                                  ka.Order.id_company ==
                                  ka.assoc_user_company.c.id_company)
                            .filter(ka.assoc_user_company.c.id_user == user_id)
                )
            if access_q.first() is None:
                return self.response_404()

            if request.method == "POST":
                stmt = (pg_insert(ka.assoc_user_f_order)
                        .values(id_user=user_id, id_order=order_id)
                        .on_conflict_do_nothing())
            else:
                stmt = ka.assoc_user_f_order.delete().where(
                    and_(ka.assoc_user_f_order.c.id_user == user_id,
                         ka.assoc_user_f_order.c.id_order == order_id))
            sess.execute(stmt)
            sess.commit()
            return self.response(200, result={
                'id': order_id,
                'is_favorite': request.method == "POST"})
        except Exception:
            sess.rollback()
            raise

    @staticmethod
    def check_order4user(order_id: int, user_id: int, is_admin: bool) -> bool:
        if not isinstance(order_id, int):
            return False
        if is_admin:
            return True

        sess: Session = db.session
        res = (sess.query(ka.Order.id)
            .join(ka.assoc_user_company,
                  ka.Order.id_company == ka.assoc_user_company.c.id_company)
            .filter(ka.assoc_user_company.c.id_user == user_id,
                    ka.Order.id == order_id)
            .limit(1)
            .first()
        )
        if res and res.id != 0:
            return True
        else:
            return False

    def _authorize_company_access(
        self,
        sess: Session,
        company_id: int,
    ) -> tuple[Optional[int], Optional[Response]]:
        try:
            if g.user is None or g.user.is_anonymous:
                return None, self.response_401()
        except NoAuthorizationError:
            return None, self.response_401()
        user_id: Optional[int] = g.user.id
        if user_id is None:
            return None, self.response_401()
        roles: list[str] = [r.name for r in security_manager.get_user_roles()]
        access_err = _check_company_access(
            sess, company_id, user_id, "Admin" in roles
        )
        if access_err is not None:
            status_code, msg = access_err
            return (
                None,
                self.response_400(message=msg)
                if status_code == 400
                else self.response_404(),
            )
        return user_id, None

    @expose("/companies/<int:company_id>/palettes/", methods=("GET",))
    @safe
    def get_company_palettes(self, company_id: int) -> Response:
        """Get current user's palette, shared palettes, and active palette for a company.
        ---
        get:
          summary: Get company color palettes
          parameters:
            - in: path
              name: company_id
              required: true
              schema:
                type: integer
          responses:
            200:
              description: Company palettes and active selection
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            404:
              $ref: '#/components/responses/404'
        """
        sess: Session = appbuilder.get_session
        try:
            user_id, err = self._authorize_company_access(sess, company_id)
            if err is not None or user_id is None:
                return err or self.response_401()

            my_palette = (
                sess.query(ka.CompanyColorPalette)
                .options(joinedload(ka.CompanyColorPalette.owner))
                .filter(
                    ka.CompanyColorPalette.company_id == company_id,
                    ka.CompanyColorPalette.owner_id == user_id,
                )
                .first()
            )
            shared_palettes = (
                sess.query(ka.CompanyColorPalette)
                .options(joinedload(ka.CompanyColorPalette.owner))
                .filter(
                    ka.CompanyColorPalette.company_id == company_id,
                    ka.CompanyColorPalette.owner_id != user_id,
                    ka.CompanyColorPalette.is_shared.is_(True),
                )
                .order_by(
                    ka.CompanyColorPalette.updated_at.desc(),
                    ka.CompanyColorPalette.id.desc(),
                )
                .all()
            )
            active_row = (
                sess.query(ka.UserCompanyActivePalette)
                .filter(
                    ka.UserCompanyActivePalette.user_id == user_id,
                    ka.UserCompanyActivePalette.company_id == company_id,
                )
                .first()
            )
            allowed_ids = {p.id for p in shared_palettes}
            if my_palette is not None:
                allowed_ids.add(my_palette.id)
            active_palette_id: Optional[int] = (
                active_row.palette_id
                if active_row is not None and active_row.palette_id in allowed_ids
                else None
            )

            return self.response(
                200,
                result={
                    "my_palette": (
                        _serialize_palette(my_palette, owner=g.user)
                        if my_palette is not None
                        else None
                    ),
                    "shared_palettes": [
                        _serialize_palette(p) for p in shared_palettes
                    ],
                    "active_palette_id": active_palette_id,
                },
            )
        except Exception:
            sess.rollback()
            logger.exception(
                "Error fetching company palettes for company_id=%s", company_id
            )
            return self.response_500(message="Internal server error")

    @expose("/companies/<int:company_id>/palettes/mine/", methods=("PUT",))
    @safe
    def upsert_my_company_palette(self, company_id: int) -> Response:
        """Create or update the current user's color palette for a company.
        ---
        put:
          summary: Upsert current user's company color palette
          parameters:
            - in: path
              name: company_id
              required: true
              schema:
                type: integer
          responses:
            200:
              description: Saved palette and active selection
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            404:
              $ref: '#/components/responses/404'
        """
        sess: Session = appbuilder.get_session
        try:
            user_id, err = self._authorize_company_access(sess, company_id)
            if err is not None or user_id is None:
                return err or self.response_401()

            payload = request.get_json(silent=True)
            if not isinstance(payload, dict):
                return self.response_400(message="Request body must be a JSON object")
            try:
                data = CompanyPaletteUpsertSchema().load(payload)
            except ValidationError as ex:
                return self.response_400(message=ex.messages)

            if _get_session_dialect_name(sess) == "postgresql":
                stmt = (
                    pg_insert(ka.CompanyColorPalette)
                    .values(
                        company_id=company_id,
                        owner_id=user_id,
                        name=data["name"],
                        colors=data["colors"],
                        is_shared=data["is_shared"],
                    )
                    .on_conflict_do_update(
                        constraint="uq_company_color_palettes_company_owner",
                        set_={
                            "name": data["name"],
                            "colors": data["colors"],
                            "is_shared": data["is_shared"],
                            "updated_at": func.now(),
                        },
                    )
                )
                sess.execute(stmt)
            else:
                palette_row = (
                    sess.query(ka.CompanyColorPalette)
                    .filter(
                        ka.CompanyColorPalette.company_id == company_id,
                        ka.CompanyColorPalette.owner_id == user_id,
                    )
                    .first()
                )
                if palette_row is None:
                    sess.add(
                        ka.CompanyColorPalette(
                            company_id=company_id,
                            owner_id=user_id,
                            name=data["name"],
                            colors=data["colors"],
                            is_shared=data["is_shared"],
                        )
                    )
                else:
                    palette_row.name = data["name"]
                    palette_row.colors = data["colors"]
                    palette_row.is_shared = data["is_shared"]
                    palette_row.updated_at = func.now()
                sess.flush()

            palette = (
                sess.query(ka.CompanyColorPalette)
                .populate_existing()
                .options(joinedload(ka.CompanyColorPalette.owner))
                .filter(
                    ka.CompanyColorPalette.company_id == company_id,
                    ka.CompanyColorPalette.owner_id == user_id,
                )
                .one()
            )

            if not data["is_shared"]:
                (
                    sess.query(ka.UserCompanyActivePalette)
                    .filter(
                        ka.UserCompanyActivePalette.palette_id == palette.id,
                        ka.UserCompanyActivePalette.user_id != user_id,
                    )
                    .update(
                        {
                            ka.UserCompanyActivePalette.palette_id: None,
                            ka.UserCompanyActivePalette.updated_at: func.now(),
                        },
                        synchronize_session=False,
                    )
                )

            if data["activate"]:
                _upsert_active_palette(sess, user_id, company_id, palette.id)
                active_palette_id: Optional[int] = palette.id
            else:
                active_palette_id = _get_valid_active_palette_id(
                    sess, user_id, company_id
                )

            serialized = _serialize_palette(palette, owner=g.user)
            sess.commit()
            return self.response(
                200,
                result={
                    "my_palette": serialized,
                    "active_palette_id": active_palette_id,
                },
            )
        except Exception:
            sess.rollback()
            logger.exception(
                "Error upserting company palette for company_id=%s", company_id
            )
            return self.response_500(message="Internal server error")

    @expose("/companies/<int:company_id>/palettes/mine/", methods=("DELETE",))
    @safe
    def delete_my_company_palette(self, company_id: int) -> Response:
        """Delete the current user's color palette for a company.
        ---
        delete:
          summary: Delete current user's company color palette
          parameters:
            - in: path
              name: company_id
              required: true
              schema:
                type: integer
          responses:
            200:
              description: Deletion flag and active palette selection
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            404:
              $ref: '#/components/responses/404'
        """
        sess: Session = appbuilder.get_session
        try:
            user_id, err = self._authorize_company_access(sess, company_id)
            if err is not None or user_id is None:
                return err or self.response_401()

            palette_q = sess.query(ka.CompanyColorPalette).filter(
                ka.CompanyColorPalette.company_id == company_id,
                ka.CompanyColorPalette.owner_id == user_id,
            )
            if _get_session_dialect_name(sess) == "postgresql":
                palette_q = palette_q.with_for_update()
            palette = palette_q.first()
            deleted = palette is not None
            if palette is not None:
                (
                    sess.query(ka.UserCompanyActivePalette)
                    .filter(ka.UserCompanyActivePalette.palette_id == palette.id)
                    .update(
                        {
                            ka.UserCompanyActivePalette.palette_id: None,
                            ka.UserCompanyActivePalette.updated_at: func.now(),
                        },
                        synchronize_session=False,
                    )
                )
                sess.delete(palette)
                sess.commit()

            active_palette_id = _get_valid_active_palette_id(
                sess, user_id, company_id
            )
            return self.response(
                200,
                result={
                    "deleted": deleted,
                    "active_palette_id": active_palette_id,
                },
            )
        except Exception:
            sess.rollback()
            logger.exception(
                "Error deleting company palette for company_id=%s", company_id
            )
            return self.response_500(message="Internal server error")

    @expose("/companies/<int:company_id>/palettes/active/", methods=("PUT",))
    @safe
    def set_active_company_palette(self, company_id: int) -> Response:
        """Select or clear the current user's active color palette for a company.
        ---
        put:
          summary: Set active company color palette
          parameters:
            - in: path
              name: company_id
              required: true
              schema:
                type: integer
          responses:
            200:
              description: Updated active palette selection
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            404:
              $ref: '#/components/responses/404'
        """
        sess: Session = appbuilder.get_session
        try:
            user_id, err = self._authorize_company_access(sess, company_id)
            if err is not None or user_id is None:
                return err or self.response_401()

            payload = request.get_json(silent=True)
            if not isinstance(payload, dict):
                return self.response_400(message="Request body must be a JSON object")
            try:
                data = CompanyPaletteActiveSchema().load(payload)
            except ValidationError as ex:
                return self.response_400(message=ex.messages)

            palette_id: Optional[int] = data["palette_id"]
            if palette_id is not None:
                palette_q = sess.query(ka.CompanyColorPalette).filter(
                    ka.CompanyColorPalette.id == palette_id,
                    ka.CompanyColorPalette.company_id == company_id,
                    or_(
                        ka.CompanyColorPalette.owner_id == user_id,
                        ka.CompanyColorPalette.is_shared.is_(True),
                    ),
                )
                if _get_session_dialect_name(sess) == "postgresql":
                    palette_q = palette_q.with_for_update(read=True)
                if palette_q.first() is None:
                    return self.response_404()

            try:
                _upsert_active_palette(sess, user_id, company_id, palette_id)
                sess.commit()
            except IntegrityError:
                sess.rollback()
                return self.response_404()

            return self.response(200, result={"active_palette_id": palette_id})
        except Exception:
            sess.rollback()
            logger.exception(
                "Error setting active company palette for company_id=%s", company_id
            )
            return self.response_500(message="Internal server error")


class KorusChartRestApi(BaseSupersetApi, BaseSupersetView):
    """Дополнительные методы Korus для работы с Чартами"""
    resource_name = "chart"
    openapi_spec_tag = "Charts"
    # openapi_spec_component_schemas = CHART_SCHEMAS

    @expose("/cds/", methods=("GET",))
    @safe
    def check_datasets(self):
        KorusUtils.check_all_datasets()
        return KorusUtils.json_response(True, 200)

    @expose("/chars/", methods=("POST",))
    @safe
    def get_chars(self) -> Response:
        """
        Получить список плавающих характеристик с их значениями
        ---
        post:
          summary: Get floating chart characteristics
          description: >-
            Получает список плавающих характеристик с их значениями
          requestBody:
            required: true
            content:
              application/json:
                schema:
                  type: object
                  properties:
                    rls_restriction:
                      type: object
                      properties:
                        column:
                          type: string
                          description: Column to filter RLS
                        value:
                          type: integer
                          description: Value to filter RLS
                    prod_hier_level:
                      type: integer
                      description: Product hierarchy level
                  required: [rls_restriction, prod_hier_level]
          responses:
            200:
              description: Chart characteristics
              content:
                application/json:
                  schema:
                    type: object
                    additionalProperties:
                      type: array
                      items:
                        type: string
                    description: Characteristic values
            401:
              $ref: '#/components/responses/401'
        """
        try:
            payload = request.get_json(silent=True)
            if payload is None:
                return self.response(400, message="Invalid request: JSON body required")
            rls_restriction = payload.get('rls_restriction', None)
            prod_tags = payload.get('prod_tags', [])

            if not isinstance(rls_restriction, dict):
                return self.response(400, message="Missing or invalid 'rls_restriction'")

            if not prod_tags:
                return self.response(200, result={})

            prod_db, schema = KorusUtils.get_product_order_db()

            soft_tbl = sa.table(SOFT_CHARS_ORDER_TABLE)
            soft_tbl.schema = schema

            chars_ds = sa.select(
                sa.column("order_id"),
                sa.column("prod_tag"),
                sa.column("char_name"),
                sa.column("char_val_name"),
            ).select_from(soft_tbl)

            result = KorusUtils.get_available_chars(
                char_ds=chars_ds,
                char_db=prod_db,
                rls_restriction=rls_restriction,
                prod_hier_level=None,
                prod_tags=prod_tags,
            )
            return KorusUtils.json_response(result, status=200)

        except SupersetSecurityException as sec_ex:
            logger.warning("Permission denied for product tree request")
            return self.response(403, message="Permission denied")

        except (SQLAlchemyError, SupersetException) as ex:
            logger.error(f"Server error in get_product_tree: {ex}")
            return self.response(500, message="Internal server error")

        except Exception as ex:
            logger.error(f"Unexpected error in get_product_tree: {ex}", exc_info=True)
            return self.response(500, message="An unexpected error occurred")

    @expose("/test-prod", methods=("POST",))
    @safe
    def test_prod(self) -> FlaskResponse:
        """
        Тестовый метод для проверки работоспособности
        ---
        post:
          summary: Test product endpoint
          description: >-
            Тестовый метод для проверки работоспособности
          requestBody:
            required: true
            content:
              application/json:
                schema:
                  type: object
          responses:
            200:
              description: Test successful
            500:
              description: Internal server error
        """
        import sqlalchemy as sa
        ds, dsdb = KorusUtils.get_selectable_by_name("order_test_cyr")
        query = (
            sa.select(
                sa.func.toJSONString(
                    sa.func.map(
                        "дескриптион",
                        ds.c.sdesc
                    )
                ).label('lalala')
            )
            .select_from(ds)
        )
        with (dsdb.get_sqla_engine_with_context() as engine):
            sql = str(query.compile(engine, compile_kwargs={"literal_binds": True}))
            logger.info(sql)
            with engine.connect() as conn:
                res = conn.execute(query)
                result = []
                for row in res:
                    result.append(json.loads(row[0]))

            return KorusUtils.json_response(result, 200)

    @expose("/raiting", methods=("POST",))
    @safe
    def raiting(self) -> FlaskResponse:
        """
        Получаем рейтинг продуктов по заданным параметрам.
        ---
        post:
          summary: Product rating according to specified parameters
          requestBody:
            required: true
            content:
              application/json:
                schema:
                  type: object
                  properties:
                    count_product:
                      type: integer
                      description: Number of products to return
                    fact:
                      type: string
                      description: ext_code базового факта из bi_fact_list. Сохранённые динамические рейтинги присылают старые коды 'money' | 'box' | 'kgl'
                    indicator:
                      type: string
                      description: Sorting type - best/worst ('best' | 'worst')
                    selected_market:
                      type: string
                      description: Selected market
                    selected_period:
                      type: string
                      description: Selected period
                    selected_options:
                      description: Optimized set products for extracting rating
                      type: object
                      properties:
                        start_product_tag:
                          type: string
                          description: Product tag of the top of an hierarchy
                        hierarhy:
                          type: array
                          items:
                            type: object
                            properties:
                              name:
                                type: string
                                description: |
                                  prod_level_name from check_selectors
                                  (prod_name for top of hierarchy)
                              selected:
                                type: boolean
                                description: is included to select products?
                              filteredTags:
                                type: array
                                items:
                                    type: string
                                description: |
                                  list from product tags from this level.
                                  Could be empty
                              reversedFilter:
                                type: boolean
                                description: |
                                  If true then include all tags except in filteredTags
                                  Otherwise include only tags from that list
                    mode:
                      type: string
                      description: what kind of rating is using
                      enum:
                        - basic
                        - advanced
                      default: advanced
                    selected_product_hierarchy:
                      type: array
                      items:
                        type: string
                      description: Selected product hierarchies
                    rls_restriction:
                      type: object
                      properties:
                        column:
                          type: string
                          description: Column to filter RLS
                        value:
                          type: integer
                          description: Value to filter RLS
                  required:
                    - count_product
                    - fact
                    - indicator
                    - selected_market
                    - selected_period
                    - selected_options
                    - rls_restriction
                    - mode
          responses:
            200:
              description: Values fetched for the selectors
            400:
              description: Invalid request, unsupported selector, missing parameters, invalid datasource type, or columns not found
            403:
              description: Permission denied
            404:
              description: Datasource not found
        """
        from superset.utils.core import get_dataset_by_name

        json_body = None
        if request.is_json:
            json_body = request.json
        else:
            return self.response(400, message="Invalid request: JSON body required")

        # Проверка обязательных параметров
        required_fields = ["count_product", "fact", "indicator", "selected_market",
                           "selected_period", "selected_options", "rls_restriction"]
        for field in required_fields:
            if field not in json_body or json_body[field] in (None, "", []):
                return self.response(400, message=f"Missing required field: {field}")

        rls_restriction = json_body.get("rls_restriction", {})
        if rls_restriction:
            if "column" not in rls_restriction:
                return self.response(400, message="Missing 'column' in rls_restriction")
            if "value" not in rls_restriction:
                return self.response(400, message="Missing 'value' in rls_restriction")

        mode = json_body.get('mode', 'advanced')

        count_product = int(json_body["count_product"])
        fact = json_body["fact"]
        indicator = json_body["indicator"]
        selected_market = json_body["selected_market"]
        selected_period = json_body["selected_period"]
        selected_options = json_body["selected_options"]

        # Допустимость факта проверяет get_fact_meta по справочнику
        allowed_indicator = {"best", "worst"}
        if indicator not in allowed_indicator:
            return self.response(400, message=f"Invalid value for 'indicator': {indicator}. Allowed values: {', '.join(allowed_indicator)}")

        # Датасет
        columns = TARGET_DATASOURCE_COLUMNS_ADV.get("TARGET")
        if not columns:
            return self.response(400, message=f"Required columns are missing in the target dataset")
        try:
            datasource, database = KorusUtils.get_selectable_by_name(TARGET_DATASOURCE.get("TARGET"))

        except (DatasourceTypeNotSupportedError, DatasourceNotFound) as ex:
            return self.response(404, message=f"Missing datasource_id for raiting")
        except SupersetSecurityException as ex:
            return self.response(403, message=ex.message)
        
        if rls_restriction['column'] != 'order_id':
            return self.response(400,
                                 message=f"Wrong rls column {rls_restriction['column']}")

        if selected_period not in PERIOD_MAPPING_SELECTOR and CUSTOM_PERIOD_SEPARATOR not in selected_period:
            return self.response(400, message=f"Used unsupported period")
        
        period_list: list[str] = []

        try:
            if CUSTOM_PERIOD_SEPARATOR in selected_period:
                period_list = KorusUtils.get_period_tags_for_custom_period(
                    selected_value=selected_period,
                    order_id_filter=rls_restriction["value"],
                )
            else:
                period_list = KorusUtils.get_period_tags_by_selected_value(
                    selected_value=selected_period,
                    order_id_filter=rls_restriction["value"],
                )
        except ValueError as ex:
            return self.response(400, message=str(ex))
        except (DatasourceTypeNotSupportedError, DatasourceNotFound):
            return self.response(404, message="Missing datasource_id for raiting")
        except SupersetSecurityException as ex:
            return self.response(403, message=ex.message)

        try:
            product_rating = KorusUtils.generate_raiting_product(
                rating_select=datasource,
                rating_db=database,
                column_names=columns,
                count_product=count_product,
                fact=fact,
                indicator=indicator,
                selected_market=selected_market,
                selected_period=period_list,
                mode=mode,
                selected_options=selected_options,
                rls_restriction=rls_restriction
            )
        except ValueError as ex:
            return self.response(400, message=str(ex))
        # для теста
        product_rating = product_rating if product_rating else []

        return self.response(200, result=product_rating)

    @expose("/product_fact_values", methods=("POST",))
    @safe
    def product_fact_values(self) -> FlaskResponse:
        """
        Значения факта для явного списка позиций выборки конструктора продукта.
        ---
        post:
          summary: Fact values for an explicit list of product positions
          description: |
            Считает значение выбранного факта для каждой позиции, переданной
            фронтом. Порядок не наводится — возвращается словарь
            {id позиции: значение}, сортировку выполняет клиент.
            Позиции, по которым нет данных, получают null.
          requestBody:
            required: true
            content:
              application/json:
                schema:
                  type: object
                  properties:
                    fact:
                      type: string
                      description: |
                        ext_code базового факта из справочника bi_fact_list
                        (fact_type = "Базовый"). Допустимые значения зависят
                        от выбранного ордера — см. /api/v1/bi_facts/by-order.
                    selected_market:
                      type: string
                      description: mkt_tag выбранного рынка
                    selected_period:
                      type: string
                      description: Значение селектора периода или кастомный период
                    mode:
                      type: string
                      enum: [basic, advanced]
                      description: |
                        Режим конструктора. Выборка всегда однородна: в
                        продвинутом позиции описаны тегами, в базовом —
                        именами уровней.
                    items:
                      type: array
                      description: Позиции выборки
                      items:
                        type: object
                        properties:
                          id:
                            type: string
                            description: |
                              Синтетический идентификатор позиции, задаётся
                              клиентом и возвращается как ключ ответа
                          tags:
                            type: array
                            items:
                              type: string
                            description: |
                              Теги продуктов позиции (advanced). Несколько
                              тегов — кастомный продукт
                          hierarchy_id:
                            type: integer
                            description: |
                              Иерархия позиции (basic). Может отличаться у
                              разных позиций одной выборки
                          levels:
                            type: array
                            description: |
                              Описание позиции для basic: пары «уровень +
                              имя» с выбранных уровней иерархии
                            items:
                              type: object
                              properties:
                                level:
                                  type: integer
                                name:
                                  type: string
                    rls_restriction:
                      type: object
                      properties:
                        column:
                          type: string
                        value:
                          type: integer
                  required:
                    - fact
                    - selected_market
                    - selected_period
                    - items
                    - rls_restriction
          responses:
            200:
              description: Values fetched for the requested positions
            400:
              description: Invalid request, unsupported fact, or fact not available for sorting
            403:
              description: Permission denied
            404:
              description: Datasource not found
        """
        if not request.is_json:
            return self.response(400, message="Invalid request: JSON body required")

        json_body = request.json

        required_fields = [
            "fact",
            "selected_market",
            "selected_period",
            "items",
            "rls_restriction",
        ]
        for field in required_fields:
            if field not in json_body or json_body[field] in (None, "", []):
                return self.response(400, message=f"Missing required field: {field}")

        fact = json_body["fact"]

        mode = json_body.get("mode", "advanced")
        if mode not in ("basic", "advanced"):
            return self.response(400, message=f"Unsupported mode: {mode}")

        rls_restriction = json_body["rls_restriction"]
        if "column" not in rls_restriction or "value" not in rls_restriction:
            return self.response(
                400, message="Missing 'column' or 'value' in rls_restriction"
            )
        if rls_restriction["column"] != "order_id":
            return self.response(
                400, message=f"Wrong rls column {rls_restriction['column']}"
            )
        # Ноль и None прошли бы проверку на наличие ключа, но ниже по коду
        # снимают фильтр по заказу — в выборку попали бы чужие заказы.
        if not _is_positive_int(rls_restriction["value"]):
            return self.response(
                400, message="'rls_restriction.value' must be a positive integer"
            )

        selected_market = json_body["selected_market"]
        if not isinstance(selected_market, str) or not selected_market.strip():
            return self.response(
                400, message="'selected_market' must be a non-empty string"
            )

        items = json_body["items"]
        if not isinstance(items, list):
            return self.response(400, message="'items' must be a list")
        for item in items:
            if not isinstance(item, dict) or "id" not in item:
                return self.response(400, message="Each item must have an 'id'")

            item_id = item.get("id")
            if mode == "advanced":
                tags = item.get("tags")
                if not isinstance(tags, list) or not all(
                    isinstance(tag, str) and tag for tag in tags
                ):
                    return self.response(
                        400,
                        message=f"Item '{item_id}': 'tags' must be a list of "
                        f"non-empty strings",
                    )
                continue

            if not _is_positive_int(item.get("hierarchy_id")):
                return self.response(
                    400,
                    message=f"Item '{item_id}': 'hierarchy_id' must be a "
                    f"positive integer",
                )
            levels = item.get("levels")
            if not isinstance(levels, list) or not levels:
                return self.response(
                    400,
                    message=f"Item '{item_id}': 'levels' must be a non-empty list",
                )
            for level in levels:
                if (
                    not isinstance(level, dict)
                    or not _is_positive_int(level.get("level"))
                    or not isinstance(level.get("name"), str)
                ):
                    return self.response(
                        400,
                        message=f"Item '{item_id}': each level needs a positive "
                        f"integer 'level' and a string 'name'",
                    )

        selected_period = json_body["selected_period"]
        if (
            selected_period not in PERIOD_MAPPING_SELECTOR
            and CUSTOM_PERIOD_SEPARATOR not in selected_period
        ):
            return self.response(400, message="Used unsupported period")

        try:
            fact_meta = KorusUtils.get_fact_meta(fact)
        except ValueError as ex:
            return self.response(400, message=str(ex))
        if not fact_meta:
            return self.response(
                400, message=f"Fact '{fact}' is not available for sorting"
            )

        try:
            if CUSTOM_PERIOD_SEPARATOR in selected_period:
                period_list = KorusUtils.get_period_tags_for_custom_period(
                    selected_value=selected_period,
                    order_id_filter=rls_restriction["value"],
                )
            else:
                period_list = KorusUtils.get_period_tags_by_selected_value(
                    selected_value=selected_period,
                    order_id_filter=rls_restriction["value"],
                )
        except ValueError as ex:
            return self.response(400, message=str(ex))
        except (DatasourceTypeNotSupportedError, DatasourceNotFound):
            return self.response(
                404, message="Missing datasource_id for product_fact_values"
            )
        except SupersetSecurityException as ex:
            return self.response(403, message=ex.message)

        try:
            datasource, database = KorusUtils.get_selectable_by_name(
                TARGET_DATASOURCE.get("TARGET")
            )
        except (DatasourceTypeNotSupportedError, DatasourceNotFound):
            return self.response(
                404, message="Missing datasource_id for product_fact_values"
            )
        except SupersetSecurityException as ex:
            return self.response(403, message=ex.message)

        # У базовых позиций собственного тега нет, они заданы комбинацией имён
        # по уровням иерархии. Резолвим их в теги и дальше считаем так же,
        # как продвинутые.
        if mode == "basic":
            try:
                tags_by_id = KorusUtils.resolve_basic_items_to_tags(
                    items=items,
                    rls_restriction=rls_restriction,
                )
            except (DatasourceTypeNotSupportedError, DatasourceNotFound):
                return self.response(
                    404, message="Missing datasource_id for product_fact_values"
                )
            except SupersetSecurityException as ex:
                return self.response(403, message=ex.message)

            items = [
                {"id": item["id"], "tags": tags_by_id.get(str(item["id"]), [])}
                for item in items
            ]

        values = KorusUtils.generate_product_fact_values(
            target_select=datasource,
            target_db=database,
            fact_meta=fact_meta,
            selected_market=json_body["selected_market"],
            selected_period=period_list,
            items=items,
            rls_restriction=rls_restriction,
        )

        return self.response(200, result=values)

    @expose("/product_set", methods=("POST",))
    @safe
    def product_set(self) -> Response:
        """
        Получение в одном запросе всей информации по продуктам, т.е. объединение
        запросов `product_tree`, `product_filters` и `chars`.
        :return: dict из трёх частей: product_tree, product_filters, chars
        ---
        post:
            summary: Get full product set information
            description: "dict из двух частей: product_tree, product_filters"
            requestBody:
                content:
                    application/json:
                        schema:
                            type: object
                            properties:
                                prod_hier_level:
                                    type: integer
                                rls_restriction:
                                    type: object
                                    properties:
                                        column:
                                            type: string
                                            description: Column to filter RLS
                                        value:
                                            type: integer
                                            description: Value to filter RLS
                                hierarchy:
                                    type: array
                                    items:
                                        type: object
                                        properties:
                                            name:
                                                type: string
                                                description: |
                                                    prod_level_name from check_selectors
                                                    (prod_name for top of hierarchy)
                                            selected:
                                                type: boolean
                                                description: is included to select products?
                                            filteredTags:
                                                type: array
                                                items:
                                                    type: string
                                                description: |
                                                    list from product tags from this level.
                                                    Could be empty
                                            filteredNames:
                                                type: array
                                                items:
                                                    type: string
                                                description: List of product names
                                            reversedFilter:
                                                type: boolean
                                                description: |
                                                    If true then include all tags except in filteredTags
                                                    Otherwise include only tags from that list
                                include:
                                    type: object
                                    properties:
                                        products:
                                            type: boolean
                                            description: Whether to include product_tree
                                            default: false
                                        filters:
                                            type: boolean
                                            description: Whether to include product_filters
                                            default: false
                                s:
                                    type: string
                                    description: Search string to filter products
                                soft_chars:
                                    type: object
                                    additionalProperties:
                                        type: array
                                        items:
                                            type: object
                                            additionalProperties:
                                                type: array
                                                items:
                                                    type: string
                                use_soft_chars:
                                    type: boolean
                                    description: |
                                        If False, soft characteristics processing is skipped entirely
                                        (no filtering, no chars retrieval). If True, soft chars are processed.
                                    default: false
            responses:
                200:
                    description: Full product set information
                    type: object
                    properties:
                        products: object
                        filters: object
                        levels: object
                        chars: object
                        start_tag: object
                400:
                    description: Invalid request, missing parameters, or empty JSON body
                403:
                    description: Permission denied
                500:
                    description: Internal server error
        """
        try:
            payload = request.get_json(silent=True)
            if payload is None:
                return self.response(400, message="Invalid request: JSON body required")

            rls_restriction = payload.get("rls_restriction", {})
            if not isinstance(rls_restriction, dict):
                return self.response(400,
                                     message="Missing or invalid 'rls_restriction'")

            prod_hier_level = payload.get("prod_hier_level")
            if prod_hier_level is None:
                return self.response(400, message="Missing 'prod_hier_level'")

            search: str = payload.get("s", "")
            soft_chars: dict[str, list[str]] = payload.get("soft_chars", {})
            #use_soft_chars: bool = payload.get("use_soft_chars", False)
            hierarchy: list[dict] = payload.get("hierarchy", [])
            what: dict[str, bool] = payload.get('include', {})
            for key in ['products', 'filters']:
                if key not in what:
                    what[key] = False  # По умолчанию всё выключено

            if not what['products'] and not what['filters']:
                return KorusUtils.json_response(obj={}, status=200)

            # не запрашиваем soft_chars, если не выбран последний уровень
            use_soft_chars = False
            if hierarchy:
                last_level = hierarchy[-1]
                if last_level.get("selected", False):
                    use_soft_chars = True

            mode: str = payload.get("mode", "advanced") #basic

            result = get_product_set_no_joins(
                hierarchy=hierarchy,
                prod_hier_level=prod_hier_level,
                search=search,
                rls_restriction=rls_restriction,
                what=what,
                soft_chars=soft_chars,
                use_soft_chars=use_soft_chars,
                mode=mode,
            )
        except SupersetSecurityException as sec_ex:
            logger.warning("Permission denied for product tree request")
            return self.response(403, message="Permission denied")

        except (SQLAlchemyError, SupersetException) as ex:
            logger.error(f"Server error in get_product_tree: {ex}")
            return self.response(500, message="Internal server error")

        except Exception as ex:
            logger.error(f"Unexpected error in get_product_tree: {ex}", exc_info=True)
            return self.response(500, message="An unexpected error occurred")

        return KorusUtils.json_response(obj=result, status=200)


class BooksRestApi(BaseSupersetApi):

    """API для получения древовидной структуры книг глав и дашбордов"""

    resource_name = "books"
    openapi_spec_tag = "Books"
    openapi_spec_component_schemas = (
        BooksTreeResponseSchema,
        BookTreeSchema,
        ChapterInTreeSchema,
        DashboardInTreeSchema,
    )

    @expose("/tree/", methods=("GET",))
    @safe
    @rison(books_tree_query_schema)
    def get_books_tree(self, **kwargs) -> Response:
        """Получить полное дерево книг с главами и дашбордами.
        ---
        get:
          summary: Get books tree with chapters and dashboards
          description: >-
            Возвращает иерархическую структуру книг, глав и дашбордов
            с учетом прав доступа текущего пользователя.
          responses:
            200:
              description: Books tree structure
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      result:
                        $ref: '#/components/schemas/BooksTreeResponseSchema'
            401:
              $ref: '#/components/responses/401'
        """
        try:
            if g.user is None or g.user.is_anonymous:
                return self.response_401()
        except NoAuthorizationError:
            return self.response_401()

        from superset.models.dashboard import Dashboard
        from superset.dashboards.filters import DashboardAccessFilter
        from flask_appbuilder.models.sqla.interface import SQLAInterface
        import superset.korus_plugin.korus_custom_filters as kf

        # Получаем параметры фильтрации
        query_params = kwargs.get('rison', {})
        title_filter = query_params.get('title_or_slug')
        favorite_filter = query_params.get('dashboard_is_favorite')
        order_id = query_params.get('order_id')

        sess: Session = appbuilder.get_session
        try:
            dashboard_datamodel = SQLAInterface(Dashboard, sess)
            base_dashboard_query = sess.query(Dashboard)

            # Фильтры суперсета
            dashboard_access_filter = DashboardAccessFilter("id", dashboard_datamodel)
            base_dashboard_query = dashboard_access_filter.apply(base_dashboard_query, [])

            # Фильтры плагина
            korus_access_filter = kf.DashboardKorusAccessFilter("korus", dashboard_datamodel)
            base_dashboard_query = korus_access_filter.apply(base_dashboard_query, kf.test_lambda())

            # Применяем фильтр по имени/slug
            if title_filter:
                title_filter_obj = DashboardTitleOrSlugFilter("dashboard_title", dashboard_datamodel)
                base_dashboard_query = title_filter_obj.apply(base_dashboard_query, title_filter)

            # Применяем фильтр по избранному
            if favorite_filter is not None:
                fav_filter_obj = DashboardFavoriteFilter("id", dashboard_datamodel)
                base_dashboard_query = fav_filter_obj.apply(base_dashboard_query, favorite_filter)

            accessible_dashboard_ids = {d.id for d in base_dashboard_query.all()}

            is_admin = security_manager.is_admin()

            if not is_admin:
                has_dashboard_read_permission = security_manager.can_access("can_read", "Dashboard")
                if not has_dashboard_read_permission:
                    result = BooksTreeResponseSchema().dump({'books': []})
                    sess.commit()
                    return self.response(200, result=result)

            # Тип пользователя для фильтрации по статусу ордера
            user_id = g.user.id
            user_type_query = sess.query(ka.ExtIntUser.is_external).filter(ka.ExtIntUser.id == user_id).first()
            is_external_user = user_type_query.is_external if user_type_query else True

            # Получаем роли (working groups) текущего юзера
            user_role_ids = [role.id for role in g.user.roles]

            # Внешние пользователи ДОЛЖНЫ передать order_id
            if is_external_user and not order_id and not is_admin:
                # Возвращаем пустой результат для внешних пользователей без ордера
                result = BooksTreeResponseSchema().dump({'books': []})
                sess.commit()
                return self.response(200, result=result)

            # Логика фильтрации глав по ордеру
            if is_admin:
                # Админ видит ВСЕ главы и дашборды из ордера (или все вообще, если order_id не указан)
                if order_id:

                    special_links_exist = sess.query(ka.assoc_chapter_order).filter(
                        ka.assoc_chapter_order.c.id_order == order_id,
                        ka.assoc_chapter_order.c.enabled == True
                    ).first()

                    if special_links_exist:
                        # Специальный ордер: главы из assoc_chapter_order
                        accessible_chapter_ids_subquery = (
                            sess.query(ka.assoc_chapter_order.c.id_chapter)
                            .filter(
                                ka.assoc_chapter_order.c.id_order == order_id,
                                ka.assoc_chapter_order.c.enabled == True
                            )
                            .distinct()
                        )
                    else:
                        # Базовый ордер: все главы компании ордера с дашбордами
                        accessible_chapter_ids_subquery = (
                            sess.query(ka.lnk_chapter_dashboard.c.id_chapter)
                            .join(Dashboard, Dashboard.id == ka.lnk_chapter_dashboard.c.id_dashboard)
                            .join(ka.assoc_dashboard_order, ka.assoc_dashboard_order.c.id_dashboard == Dashboard.id)
                            .filter(
                                ka.assoc_dashboard_order.c.id_order == order_id,
                                ka.lnk_chapter_dashboard.c.id_dashboard.in_(accessible_dashboard_ids)
                            )
                            .distinct()
                        )
                else:
                    # Админ без order_id: все главы с дашбордами из accessible_dashboard_ids
                    accessible_chapter_ids_subquery = (
                        sess.query(ka.lnk_chapter_dashboard.c.id_chapter)
                        .filter(ka.lnk_chapter_dashboard.c.id_dashboard.in_(accessible_dashboard_ids))
                        .distinct()
                    )
            elif order_id:
                # Внешний - проверяем, внутренний - показываем все
                order_status_condition = True if not is_external_user else ka.Order.is_actual

                # Проверяем есть ли специальные связи для этого ордера
                special_links_exist = sess.query(ka.assoc_chapter_order).filter(
                    ka.assoc_chapter_order.c.id_order == order_id,
                    ka.assoc_chapter_order.c.enabled == True
                ).first()

                if special_links_exist:
                    # Если есть специальные связи - показываем ТОЛЬКО их
                    # Для специальных ордеров НЕ фильтруем по assoc_role_chapter
                    # Фильтрация идет через dashboard_roles (заполненные скриптом экспорта)
                    accessible_chapter_ids_subquery = (
                        sess.query(ka.assoc_chapter_order.c.id_chapter)
                        .join(ka.Order, ka.Order.id == ka.assoc_chapter_order.c.id_order)
                        .filter(
                            ka.assoc_chapter_order.c.id_order == order_id,
                            ka.assoc_chapter_order.c.enabled == True,
                            order_status_condition
                        )
                        .distinct()
                    )
                else:
                    # Если нет специальных связей - показываем базовые через Company → Role → Chapter
                    # Фильтруем по ролям юзера И доступным дашбордам
                    accessible_chapter_ids_subquery = (
                        sess.query(ka.assoc_role_chapter.c.id_chapter)
                        .join(ka.assoc_role_company, ka.assoc_role_chapter.c.id_role == ka.assoc_role_company.c.id_role)
                        .join(ka.Company, ka.assoc_role_company.c.id_company == ka.Company.id)
                        .join(ka.Order, ka.Order.id_company == ka.Company.id)
                        .join(ka.lnk_chapter_dashboard, ka.lnk_chapter_dashboard.c.id_chapter == ka.assoc_role_chapter.c.id_chapter)
                        .filter(
                            ka.Order.id == order_id,
                            order_status_condition,
                            ka.assoc_role_chapter.c.id_role.in_(user_role_ids),
                            ka.lnk_chapter_dashboard.c.id_dashboard.in_(accessible_dashboard_ids)
                        )
                        .distinct()
                    )
            else:
                # Если order_id не передан - показываем все доступные главы с дашбордами
                # Фильтруем по ролям юзера
                accessible_chapter_ids_subquery = (
                    sess.query(ka.lnk_chapter_dashboard.c.id_chapter)
                    .join(ka.assoc_role_chapter, ka.assoc_role_chapter.c.id_chapter == ka.lnk_chapter_dashboard.c.id_chapter)
                    .filter(
                        ka.lnk_chapter_dashboard.c.id_dashboard.in_(accessible_dashboard_ids),
                        ka.assoc_role_chapter.c.id_role.in_(user_role_ids)
                    )
                    .distinct()
                )

            # Материализуем id доступных глав один раз (вместо коррелированного
            # подзапроса, выполнявшегося на каждой книге)
            accessible_chapter_ids = [r[0] for r in accessible_chapter_ids_subquery.all()]

            # Описания одним запросом, без вытягивания image-блоба (только факт наличия)
            desc_map: dict[int, tuple[Any, bool]] = {}
            if accessible_dashboard_ids:
                _desc_rows = (
                    sess.query(
                        ka.DashboardDescription.id_dashboard,
                        ka.DashboardDescription.description,
                        (func.length(func.coalesce(ka.DashboardDescription.image, '')) > 0),
                    )
                    .filter(ka.DashboardDescription.id_dashboard.in_(accessible_dashboard_ids))
                    .all()
                )
                for _id_dashboard, _description, _has_image in _desc_rows:
                    desc_map[_id_dashboard] = (_description, bool(_has_image))

            # Всё дерево одним запросом: Book ⋈ Chapter ⋈ lnk ⋈ Dashboard,
            # отфильтрованным один раз. Вложенную структуру собираем в Python.
            books_data = []
            if accessible_chapter_ids and accessible_dashboard_ids:
                tree_rows = (
                    sess.query(
                        ka.Book.id,
                        ka.Book.name,
                        ka.Book.display_order,
                        ka.Chapter.id,
                        ka.Chapter.name,
                        ka.Chapter.display_order,
                        Dashboard,
                        ka.lnk_chapter_dashboard.c.display_order,
                    )
                    .join(ka.Chapter, ka.Chapter.id_book == ka.Book.id)
                    .join(ka.lnk_chapter_dashboard, ka.lnk_chapter_dashboard.c.id_chapter == ka.Chapter.id)
                    .join(Dashboard, Dashboard.id == ka.lnk_chapter_dashboard.c.id_dashboard)
                    .filter(
                        ka.Chapter.id.in_(accessible_chapter_ids),
                        Dashboard.id.in_(accessible_dashboard_ids),
                    )
                    .order_by(
                        ka.Book.display_order, ka.Book.name,
                        ka.Chapter.display_order, ka.Chapter.name,
                        ka.lnk_chapter_dashboard.c.display_order, Dashboard.dashboard_title,
                    )
                    .all()
                )

                _book_index: dict[int, dict] = {}
                _chapter_index: dict[int, dict] = {}
                for (
                    book_id, book_name, book_order,
                    chapter_id, chapter_name, chapter_order,
                    dash_obj, display_order,
                ) in tree_rows:
                    book_dict = _book_index.get(book_id)
                    if book_dict is None:
                        book_dict = {
                            'id': book_id,
                            'name': book_name,
                            'display_order': book_order,
                            'chapters': [],
                        }
                        _book_index[book_id] = book_dict
                        books_data.append(book_dict)

                    chapter_dict = _chapter_index.get(chapter_id)
                    if chapter_dict is None:
                        chapter_dict = {
                            'id': chapter_id,
                            'name': chapter_name,
                            'display_order': chapter_order,
                            'dashboards': [],
                        }
                        _chapter_index[chapter_id] = chapter_dict
                        book_dict['chapters'].append(chapter_dict)

                    dashboard_image_url = None
                    dashboard_description = None
                    _desc = desc_map.get(dash_obj.id)
                    if _desc:
                        dashboard_description, _has_image = _desc
                        if _has_image:
                            dashboard_image_url = Dashboard.custom_image_url(
                                dash_obj.id, dash_obj.changed_on
                            )

                    chapter_dict['dashboards'].append({
                        'id': dash_obj.id,
                        'dashboard_title': dash_obj.dashboard_title,
                        'slug': dash_obj.slug,
                        'url': dash_obj.url,
                        'thumbnail_url': dash_obj.thumbnail_url,
                        'dashboard_description': dashboard_description,
                        'dashboard_image_url': dashboard_image_url,
                        'changed_on': dash_obj.changed_on.isoformat() if dash_obj.changed_on else None,
                        'changed_on_delta_humanized': dash_obj.changed_on_humanized,
                        'published': dash_obj.published,
                        'display_order': display_order,
                    })

            result = BooksTreeResponseSchema().dump({'books': books_data})
            sess.commit()
            return self.response(200, result=result)

        except Exception as ex:
            sess.rollback()
            logger.exception("Error fetching books tree")
            return self.response_500(message=str(ex))

    @expose("/dashboards_outside_books/", methods=("GET",))
    @safe
    @rison(books_tree_query_schema)
    def get_dashboards_outside_books(self, **kwargs) -> Response:
        """Получить дашборды, не входящие ни в одну книгу.
        ---
        get:
          summary: Get dashboards not in any book
          description: >-
            Возвращает список дашбордов, которые не привязаны ни к одной главе
            с учетом прав доступа текущего пользователя.
          responses:
            200:
              description: Dashboards list
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      result:
                        type: array
                        items:
                          $ref: '#/components/schemas/DashboardInTreeSchema'
            401:
              $ref: '#/components/responses/401'
        """
        try:
            if g.user is None or g.user.is_anonymous:
                return self.response_401()
        except NoAuthorizationError:
            return self.response_401()

        from superset.models.dashboard import Dashboard
        from superset.dashboards.filters import DashboardAccessFilter
        from flask_appbuilder.models.sqla.interface import SQLAInterface
        import superset.korus_plugin.korus_custom_filters as kf

        query_params = kwargs.get('rison', {})
        title_filter = query_params.get('title_or_slug')
        favorite_filter = query_params.get('dashboard_is_favorite')

        sess: Session = appbuilder.get_session
        try:
            dashboard_datamodel = SQLAInterface(Dashboard, sess)
            base_dashboard_query = sess.query(Dashboard)

            dashboard_access_filter = DashboardAccessFilter("id", dashboard_datamodel)
            base_dashboard_query = dashboard_access_filter.apply(base_dashboard_query, [])

            korus_access_filter = kf.DashboardKorusAccessFilter("korus", dashboard_datamodel)
            base_dashboard_query = korus_access_filter.apply(base_dashboard_query, kf.test_lambda())

            if title_filter:
                title_filter_obj = DashboardTitleOrSlugFilter("dashboard_title", dashboard_datamodel)
                base_dashboard_query = title_filter_obj.apply(base_dashboard_query, title_filter)

            if favorite_filter is not None:
                fav_filter_obj = DashboardFavoriteFilter("id", dashboard_datamodel)
                base_dashboard_query = fav_filter_obj.apply(base_dashboard_query, favorite_filter)

            dashboards_in_books_subquery = (
                sess.query(ka.lnk_chapter_dashboard.c.id_dashboard)
                .distinct()
            )

            # Исключаем дашборды из книг
            base_dashboard_query = base_dashboard_query.filter(
                ~Dashboard.id.in_(dashboards_in_books_subquery)
            ).order_by(Dashboard.dashboard_title)

            dashboards_data = []
            for dash_obj in base_dashboard_query.all():
                desc_record = (
                    sess.query(ka.DashboardDescription)
                    .filter(ka.DashboardDescription.id_dashboard == dash_obj.id)
                    .first()
                )

                dashboard_image_url = None
                dashboard_description = None
                if desc_record:
                    dashboard_description = desc_record.description
                    if desc_record.image:
                        dashboard_image_url = Dashboard.custom_image_url(
                            dash_obj.id, dash_obj.changed_on
                        )

                dashboards_data.append({
                    'id': dash_obj.id,
                    'dashboard_title': dash_obj.dashboard_title,
                    'slug': dash_obj.slug,
                    'url': dash_obj.url,
                    'thumbnail_url': dash_obj.thumbnail_url,
                    'dashboard_description': dashboard_description,
                    'dashboard_image_url': dashboard_image_url,
                    'changed_on': dash_obj.changed_on.isoformat() if dash_obj.changed_on else None,
                    'changed_on_delta_humanized': dash_obj.changed_on_humanized,
                    'published': dash_obj.published,
                    'display_order': 0,
                })

            sess.commit()
            return self.response(200, result=dashboards_data)

        except Exception as ex:
            sess.rollback()
            logger.exception("Error fetching dashboards outside books")
            return self.response_500(message=str(ex))


class KorusDashboardStateRestApi(BaseSupersetApi):
    """Приём действий пользователя на дашборде.

    Отдельно от /superset/log/: тот закрыт правом can_log, которого нет у
    пользовательских ролей, и FAB разворачивает такой запрос на логин.
    """

    resource_name = "dashboard_state"
    openapi_spec_tag = "Dashboard State"

    @expose("/", methods=("POST",))
    @safe
    @login_required
    def post(self) -> Response:
        """Log a dashboard action.
        ---
        post:
          summary: Log a dashboard action
          responses:
            204:
              description: Event logged
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
        """
        payload = request.get_json(silent=True)
        if not isinstance(payload, dict):
            return self.response_400(message="Ожидается JSON-объект")

        if not log_business_event(payload, getattr(g.user, "id", None)):
            return self.response_400(message="Неизвестный action_type")

        return self.response(204)
