import json
import logging

from typing import Any

from flask import g, Response, request
from flask_appbuilder.api import expose, safe, rison
from flask_jwt_extended.exceptions import NoAuthorizationError
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Query, Session
from sqlalchemy.sql import not_, or_, func, operators as op

import superset.korus_plugin.custom_models as ka
from superset.views.base_api import BaseSupersetApi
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
                      DashboardInTreeSchema)

from superset import appbuilder, security_manager, db
from ..constants import PRODUCT_SELECTOR_NAME, TARGET_DATASOURCE_COLUMNS_ADV, \
    TARGET_DATASOURCE, DATASOURCE_TYPE, PERIOD_MAPPING_SELECTOR, SELECTOR_DATASOURCES, \
    CUSTOM_PERIOD_SEPARATOR
from ..daos.datasource import Datasource, DatasourceDAO
from ..daos.exceptions import DatasourceTypeNotSupportedError, DatasourceNotFound
from ..exceptions import SupersetSecurityException, SupersetException
from ..superset_typing import FlaskResponse
from ..utils.core import DatasourceType
from ..views.base import BaseSupersetView

import simplejson as sjson

logger = logging.getLogger(__name__)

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
                                      OrdersByCompanyUserResponseSchema)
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

        sess: Session = appbuilder.get_session
        try:
            query: Query
            if 'Admin' in roles:
                query = (
                    sess.query(ka.Company.id, ka.Company.name)
                        .order_by(ka.Company.name)
                )
            else:
                query = (
                    sess.query(ka.Company.id, ka.Company.name)
                        .join(ka.assoc_user_company,
                              ka.assoc_user_company.c.id_company == ka.Company.id)
                        .filter(ka.assoc_user_company.c.id_user == user_id)
                        .order_by(ka.Company.name)
                )
            companies_with_orders = (
                sess.query(ka.Order.id_company)
                .distinct()
            )
            query = query.filter(ka.Company.id.in_(companies_with_orders))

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
            companies = [{'id': row.id, 'name': row.name} for row in res]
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
        roles: list[str] = [r.name for r in security_manager.get_user_roles()]
        user_id: int = g.user.id

        sess: Session = appbuilder.get_session
        try:
            query: Query
            if 'Admin' in roles:
                query = (
                    sess.query(ka.Order.id, ka.Order.name,
                               not_(ka.Order.is_actual).label("on_hold"))
                        .filter(ka.Order.id_company == company_id)
                        .order_by(ka.Order.name)
                )
            else:
                """
                Если пользователь внешний, то не показываем ему ордера «on_hold»
                """
                query = (
                    sess.query(ka.Order.id, ka.Order.name,
                               not_(ka.Order.is_actual).label("on_hold"))
                        .join(ka.assoc_user_company, ka.Order.id_company ==
                              ka.assoc_user_company.c.id_company)
                        .join(ka.ExtIntUser, ka.ExtIntUser.id == user_id,
                              isouter=True)
                        .filter(ka.assoc_user_company.c.id_user == user_id,
                                ka.assoc_user_company.c.id_company == company_id,
                                or_(not_(func.coalesce(ka.ExtIntUser.is_external, True)),
                                    ka.Order.is_actual
                                ))
                    .order_by(ka.Order.name)
                )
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
                             'on_hold': row.on_hold} for row in orders]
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
            prod_hier_level = payload.get('prod_hier_level', None)
            prod_tags = payload.get('prod_tags', [])

            if not isinstance(rls_restriction, dict):
                return self.response(400, message="Missing or invalid 'rls_restriction'")

            if prod_hier_level is None:
                return self.response(400, message="Missing 'prod_hier_level'")

            from superset.constants import CHARS_SELECTOR_NAME
            datasource, database = KorusUtils.get_selectable_by_name(CHARS_SELECTOR_NAME)

            if isinstance(datasource, Response):
                return datasource

            result = KorusUtils.get_available_chars(
                char_ds=datasource,
                char_db=database,
                rls_restriction=rls_restriction,
                prod_hier_level=prod_hier_level,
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
                      description: Sales metric - money/box/kg ('money' | 'box' | 'kgl')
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

        # Проверка допустимых значений для fact и indicator
        allowed_fact = {"money", "box", "kgl"}
        allowed_indicator = {"best", "worst"}
        if fact not in allowed_fact:
            return self.response(400, message=f"Invalid value for 'fact': {fact}. Allowed values: {', '.join(allowed_fact)}")
        if indicator not in allowed_indicator:
            return self.response(400, message=f"Invalid value for 'indicator': {indicator}. Allowed values: {', '.join(allowed_indicator)}")

        # продукты
        # columns_product = SELECTOR_COLUMNS.get("Product")
        # if not columns_product:
        #     return self.response(400, message=f"Unsupported selector: Product")
        # datasource_id_product = get_dataset_by_name(SELECTOR_DATASOURCES.get("Product"))
        # if not datasource_id_product:
        #     return self.response(400, message=f"Missing datasource_id_product for selector: Product")
        # datasource_type_product = DATASOURCE_TYPE
        # if not datasource_type_product:
        #     return self.response(400, message=f"Missing datasource_type_product for selector: Product")
        # try:
        #     datasource_product = DatasourceDAO.get_datasource(
        #         DatasourceType(datasource_type_product), datasource_id_product
        #     )
        #     datasource_product.raise_for_access()
        # except ValueError:
        #     return self.response(400, message=f"Invalid datasource type: {datasource_type_product}")
        # except (DatasourceTypeNotSupportedError, DatasourceNotFound) as ex:
        #     return self.response(404, message=f"Missing datasource_id for selector: Product")
        # except SupersetSecurityException as ex:
        #     return self.response(403, message=ex.message)
        # denormalize_column_product = not datasource_product.normalize_columns
        # product_tag_for_raiting = datasource_product.generate_product_raiting(
        #   column_names=[col.upper() for col in columns_product],
        #   denormalize_columns=denormalize_column_product,
        #   rls_restriction=rls_restriction,
        # )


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
        # для теста
        product_rating = product_rating if product_rating else []

        return self.response(200, result=product_rating)

    @expose("/raiting_debug", methods=("POST",))
    @safe
    def raiting_debug(self) -> FlaskResponse:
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
                      description: Sales metric - money/box/kg ('money' | 'box' | 'kgl')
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
        raise NotImplementedError("Method rating_debug disabled")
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

        # Проверка допустимых значений для fact и indicator
        allowed_fact = {"money", "box", "kgl"}
        allowed_indicator = {"best", "worst"}
        if fact not in allowed_fact:
            return self.response(400, message=f"Invalid value for 'fact': {fact}. Allowed values: {', '.join(allowed_fact)}")
        if indicator not in allowed_indicator:
            return self.response(400, message=f"Invalid value for 'indicator': {indicator}. Allowed values: {', '.join(allowed_indicator)}")

        # Датасет
        columns = TARGET_DATASOURCE_COLUMNS_ADV.get("TARGET")
        if not columns:
                return self.response(400, message=f"Required columns are missing in the target dataset")
        datasource_id = get_dataset_by_name(TARGET_DATASOURCE.get("TARGET"))
        if not datasource_id:
            return self.response(400, message=f"Missing datasource_id for raiting: TARGET")
        datasource_type = DATASOURCE_TYPE
        datasource: Datasource | None
        try:
            datasource = DatasourceDAO.get_datasource(
                DatasourceType(datasource_type), datasource_id
            )
            datasource.raise_for_access()

        except ValueError:
            return self.response(400, message=f"Invalid datasource type: {datasource_type}")
        except (DatasourceTypeNotSupportedError, DatasourceNotFound) as ex:
            return self.response(404, message=f"Missing datasource_id for raiting")
        except SupersetSecurityException as ex:
            return self.response(403, message=ex.message)
        denormalize_column = not datasource.normalize_columns

        if selected_period not in PERIOD_MAPPING_SELECTOR:
            return self.response(400, message=f"Used unsupported period")
        if rls_restriction['column'] != 'order_id':
            return self.response(400,
                                 message=f"Wrong rls column {rls_restriction['column']}")

        period_list: list[str] = []
        try:
            per_ds = DatasourceDAO.get_datasource(
                DatasourceType.TABLE, get_dataset_by_name(SELECTOR_DATASOURCES['Period'])
            )
            per_ds.raise_for_access()
            period_list = per_ds.get_period_tags_by_selected_value(
                selected_value=selected_period,
                order_id_filter=rls_restriction['value']
            )
        except (DatasourceTypeNotSupportedError, DatasourceNotFound) as ex:
            return self.response(404, message=f"Missing datasource_id for raiting")
        except SupersetSecurityException as ex:
            return self.response(403, message=ex.message)

        sql = datasource.generate_raiting_product_debug(
            column_names=columns,
            count_product=count_product,
            fact=fact,
            indicator=indicator,
            selected_market=selected_market,
            selected_period=period_list,
            mode=mode,
            selected_options=selected_options,
            rls_restriction=rls_restriction,
            denormalize_columns=denormalize_column
        )

        return self.response(200, result=sql)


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
            use_soft_chars: bool = payload.get("use_soft_chars", False)
            hierarchy: list[dict] = payload.get("hierarchy", [])
            what: dict[str, bool] = payload.get('include', {})
            for key in ['products', 'filters']:
                if key not in what:
                    what[key] = False  # По умолчанию всё выключено

            if not what['products'] and not what['filters']:
                return KorusUtils.json_response(obj={}, status=200)

            result = get_product_set_no_joins(
                hierarchy=hierarchy,
                prod_hier_level=prod_hier_level,
                search=search,
                rls_restriction=rls_restriction,
                what=what,
                soft_chars=soft_chars,
                use_soft_chars=use_soft_chars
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

            accessible_book_ids_subquery = (
                sess.query(ka.Chapter.id_book)
                .filter(ka.Chapter.id.in_(accessible_chapter_ids_subquery))
                .distinct()
            )

            books_query = (
                sess.query(ka.Book)
                .filter(ka.Book.id.in_(accessible_book_ids_subquery))
                .order_by(ka.Book.display_order, ka.Book.name)
            )

            books_data = []
            for book in books_query.all():

                chapters_data = []

                chapters_query = (
                    sess.query(ka.Chapter)
                    .filter(
                        ka.Chapter.id_book == book.id,
                        ka.Chapter.id.in_(accessible_chapter_ids_subquery)
                    )
                    .order_by(ka.Chapter.display_order, ka.Chapter.name)
                )

                for chapter in chapters_query.all():
                    dashboards_query = (
                        sess.query(
                            Dashboard,
                            ka.lnk_chapter_dashboard.c.display_order
                        )
                        .join(
                            ka.lnk_chapter_dashboard,
                            Dashboard.id == ka.lnk_chapter_dashboard.c.id_dashboard
                        )
                        .filter(
                            ka.lnk_chapter_dashboard.c.id_chapter == chapter.id,
                            Dashboard.id.in_(accessible_dashboard_ids)
                        )
                        .order_by(ka.lnk_chapter_dashboard.c.display_order, Dashboard.dashboard_title)
                    )

                    dashboards_data = []
                    for dash_obj, display_order in dashboards_query.all():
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
                                dashboard_image_url = f"/api/v1/dashboard/{dash_obj.id}/custom_image/"

                        dashboards_data.append({
                            'id': dash_obj.id,
                            'dashboard_title': dash_obj.dashboard_title,
                            'url': dash_obj.url,
                            'thumbnail_url': dash_obj.thumbnail_url,
                            'dashboard_description': dashboard_description,
                            'dashboard_image_url': dashboard_image_url,
                            'changed_on': dash_obj.changed_on.isoformat() if dash_obj.changed_on else None,
                            'changed_on_delta_humanized': dash_obj.changed_on_humanized,
                            'published': dash_obj.published,
                            'display_order': display_order,
                        })

                    if dashboards_data:
                        chapters_data.append({
                            'id': chapter.id,
                            'name': chapter.name,
                            'display_order': chapter.display_order,
                            'dashboards': dashboards_data,
                        })

                if chapters_data:
                    books_data.append({
                        'id': book.id,
                        'name': book.name,
                        'display_order': book.display_order,
                        'chapters': chapters_data,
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
                        dashboard_image_url = f"/api/v1/dashboard/{dash_obj.id}/custom_image/"

                dashboards_data.append({
                    'id': dash_obj.id,
                    'dashboard_title': dash_obj.dashboard_title,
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
