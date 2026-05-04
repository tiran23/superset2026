import logging
from typing import Any

from flask_appbuilder.models.filters import BaseFilter
from flask_appbuilder.security.sqla.models import assoc_user_role
from sqlalchemy.orm import Query, Session
from sqlalchemy.sql import or_, and_, not_
from superset import appbuilder, security_manager, feature_flag_manager
from flask import current_app, request, g

from superset.models.dashboard import Dashboard, User, DashboardRoles
from superset.korus_plugin.custom_models import (
    Order,
    assoc_user_company,
    assoc_dashboard_order, assoc_role_company,
    ExtIntUser,
)
from superset.korus_plugin.api import KorusCurrentUserRestApi

import prison

logger = logging.getLogger(__name__)

def test_lambda() -> list:
    return []

class DashboardKorusAccessFilter(BaseFilter):
    def apply(self, query: Query, value: Any) -> Query:

        if not g.user or not g.user.is_authenticated:
            return query.filter(False)

        is_feature_enabled = feature_flag_manager.is_feature_enabled

        if security_manager.is_admin():
            return query

        rison_string = request.args.get('q')
        if rison_string:
            param: dict = prison.loads(rison_string)
            user_id: int = g.user.id
            is_admin: bool = security_manager.is_admin()
            order_id: int

            sess: Session = appbuilder.get_session
            if 'order_id' not in param.keys() or param['order_id'] is None:
                # найти дефолтный ордер
                order_query: Query = (
                    sess.query(Order.id)
                    .join(assoc_user_company,
                          Order.id_company == assoc_user_company.c.id_company)
                    .filter(or_(assoc_user_company.c.id_user == user_id,
                                is_admin))
                )
                res = order_query.first()
                if res:
                    order_id = res.id
                else:
                    order_id = 0
            else:
                order_id = param['order_id']
                """
                if not KorusCurrentUserRestApi.save_order_in_session(order_id,
                                                                     user_id,
                                                                     is_admin):
                    raise ValueError(f"Передан некорректный order_id: {order_id}")
                app_session['order_id'] = order_id
                """

            # Определяем тип пользователя: внутренний (is_external=false) или внешний (is_external=true)
            user_type_query = sess.query(ExtIntUser.is_external).filter(ExtIntUser.id == user_id).first()
            is_external_user = user_type_query.is_external if user_type_query else True  # По умолчанию внешний
            
            # logger.warning(f"ORDER_ID: {order_id}, USER_ID: {user_id}, IS_EXTERNAL: {is_external_user}")
            
            # Формируем условие для фильтрации по статусу ордера
            # Внутренние пользователи видят дашборды из всех ордеров (активных и on hold)
            # Внешние пользователи видят дашборды только из активных ордеров
            order_status_condition = True if not is_external_user else Order.is_actual
            
            order_filter_query: Query = (
                sess.query(assoc_dashboard_order.c.id_dashboard)
                    .join(Order, Order.id == assoc_dashboard_order.c.id_order)
                    .join(assoc_role_company,
                          assoc_role_company.c.id_company == Order.id_company)
                    .join(DashboardRoles, and_(
                        DashboardRoles.c.role_id == assoc_role_company.c.id_role,
                        DashboardRoles.c.dashboard_id == assoc_dashboard_order.c.id_dashboard
                    ))
                    .where(order_status_condition,
                           DashboardRoles.c.role_id.in_(
                               [x.id for x in security_manager.get_user_roles()]
                           ),
                           Order.id == order_id
                   )
            )

            filtered_query: Query = query.filter(
                or_(
                    Dashboard.id.in_(order_filter_query),
                    ~Dashboard.published
                )
            )
            
            # Для отладки: раскомментировать эти строки чтобы видеть SQL запрос
            """
            w = filtered_query.statement.compile(
               dialect=appbuilder.get_session.bind.dialect,
               compile_kwargs={"literal_binds": True})
            logger.warning(f"KORUS FILTER SQL - User: {user_id}, External: {is_external_user}, Order: {order_id}")
            logger.warning(str(w))
            """
            return filtered_query
        return query
