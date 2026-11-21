from typing import Optional

from flask import g
from sqlalchemy import and_, case, exists, false, literal, or_, true
from sqlalchemy.orm import aliased
from sqlalchemy.sql.elements import ColumnElement

from superset import security_manager
from superset.extensions import db
from superset.korus_plugin.custom_models import (
    ExtIntUser,
    Order,
    assoc_dashboard_order,
    assoc_role_company,
    assoc_user_company,
)
from superset.models.dashboard import DashboardRoles

# так внешним показываются внутренние авторы
INTERNAL_AUTHOR_NAME = "НДФ"


class SavesAccess:
    """
    SQL conditions for checking current user's access to the data of a save
    (order, company, dashboard). Used on "My saves" page for availability flags,
    filtering and sorting.
    """

    def __init__(self) -> None:
        self.user_id: int = g.user.id
        self.is_admin: bool = security_manager.is_admin()
        self.role_ids: list[int] = [role.id for role in security_manager.get_user_roles()]
        is_external = (
            db.session.query(ExtIntUser.is_external)
            .filter(ExtIntUser.id == self.user_id)
            .scalar()
        )
        # нет записи или NULL считаем внешним, как в /me/orders/
        self.is_external: bool = is_external is not False

    def order_available(self, order_id: ColumnElement) -> ColumnElement:
        """Order is available if it is in user's orders list, same as /me/orders/."""
        if self.is_admin:
            return true()
        # алиасы, чтобы exists не скоррелировался с join-ами внешнего запроса
        order = aliased(Order)
        user_company = assoc_user_company.alias()
        return exists().where(
            order.id == order_id,
            user_company.c.id_company == order.id_company,
            user_company.c.id_user == self.user_id,
            order.is_actual if self.is_external else true(),
        )

    def company_available(self, company_id: ColumnElement) -> ColumnElement:
        """Company is available if it is in user's companies list, same as /me/companies/."""
        if self.is_admin:
            return true()
        user_company = assoc_user_company.alias()
        return exists().where(
            user_company.c.id_company == company_id,
            user_company.c.id_user == self.user_id,
        )

    def dashboard_available(
        self, order_id: ColumnElement, dashboard_id: ColumnElement
    ) -> ColumnElement:
        """
        Dashboard is available if it opens in the order, same as DashboardKorusAccessFilter.
        Special orders are already accounted in lnk_dashboard_orders by export.
        """
        if self.is_admin:
            return true()
        if not self.role_ids:
            return false()
        order = aliased(Order)
        dashboard_order = assoc_dashboard_order.alias()
        role_company = assoc_role_company.alias()
        dashboard_roles = DashboardRoles.alias()
        return exists().where(
            dashboard_order.c.id_order == order_id,
            dashboard_order.c.id_dashboard == dashboard_id,
            order.id == dashboard_order.c.id_order,
            role_company.c.id_company == order.id_company,
            dashboard_roles.c.role_id == role_company.c.id_role,
            dashboard_roles.c.dashboard_id == dashboard_order.c.id_dashboard,
            dashboard_roles.c.role_id.in_(self.role_ids),
            order.is_actual if self.is_external else true(),
        )

    def owner_display_name(
        self, owner_username: ColumnElement, owner_id: ColumnElement
    ) -> ColumnElement:
        """
        Author shown to the user: external user sees internal authors as НДФ.
        Search, filters and sorting use this value, so the login can't be found.
        """
        if not self.is_external:
            return owner_username
        owner_flag = aliased(ExtIntUser)
        is_internal_owner = exists().where(
            owner_flag.id == owner_id,
            owner_flag.is_external.is_(False),
        )
        return case((is_internal_owner, literal(INTERNAL_AUTHOR_NAME)), else_=owner_username)

    def shared_visible(
        self, is_shared: ColumnElement, is_shared_internal: ColumnElement
    ) -> ColumnElement:
        """Someone else's save is visible: external user sees shared with all only."""
        if self.is_external:
            return is_shared
        return or_(is_shared, is_shared_internal)

    def all_available(
        self,
        order_id: ColumnElement,
        company_id: ColumnElement,
        dashboard_id: Optional[ColumnElement] = None,
    ) -> ColumnElement:
        """All data of the save is available. Without dashboard for selectors and custom products."""
        conditions = [self.order_available(order_id), self.company_available(company_id)]
        if dashboard_id is not None:
            conditions.append(self.dashboard_available(order_id, dashboard_id))
        return and_(*conditions)
