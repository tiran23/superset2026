import logging
from typing import Optional

from flask_appbuilder.security.sqla.models import User
from flask_sqlalchemy import BaseQuery

from superset.extensions import db
from superset.korus_plugin.custom_models import (
    Order,
    assoc_dashboard_order,
    assoc_role_company,
)
from superset.models.dashboard import DashboardRoles
from superset.user_selectors.constants import (
    RoleList,
    RepositorySession
)


logger = logging.getLogger(__name__)


class AbUserRoleRepository:
    
    def __init__(self, session: Optional[RepositorySession] = None):
        """
        Initialize AbUserRoleRepository with database session.
        
        Args:
            session: Optional SQLAlchemy session, defaults to db.session
        """
        self.session: RepositorySession = session if session else db.session

    def get_user_roles(self, user_id: int) -> RoleList:
        """
        Get all roles of a user by their ID.
        
        Args:
            user_id: ID of the user
            
        Returns:
            RoleList: List of roles of the user
        """
        user: User = self.session.query(User).filter_by(id=user_id).first()
        if not user:
            logger.warning(f"User with id {user_id} not found")
            return []
        
        return user.roles

    def get_accessible_dashboard_order_pairs(self, user_id: int) -> set[tuple[int, int]]:
        """
        Get all accessible dashboard-order pairs for a user through their roles.
        
        Logic: User → Roles → Dashboards → Orders
        
        Args:
            user_id: ID of the user to get accessible pairs for
            
        Returns:
            set[tuple[int, int]]: Set of (order_id, dashboard_id) pairs accessible to the user
        """
        
        try:
            user_roles = self.get_user_roles(user_id)
            role_ids = [role.id for role in user_roles]
            
            if not role_ids:
                return set()

            accessible_dashboards_query = (
                self.session.query(DashboardRoles.c.dashboard_id)
                .filter(DashboardRoles.c.role_id.in_(role_ids))
            )
            
            accessible_dashboard_ids = [row[0] for row in accessible_dashboards_query.all()]
            
            if not accessible_dashboard_ids:
                return set()

            query: BaseQuery = (
                self.session.query(
                    assoc_dashboard_order.c.id_dashboard,
                    assoc_dashboard_order.c.id_order
                )
                .join(Order, Order.id == assoc_dashboard_order.c.id_order)
                .filter(assoc_dashboard_order.c.id_dashboard.in_(accessible_dashboard_ids))
                .filter(Order.is_actual == True)
            )
            
            pairs = set()
            for dashboard_id, order_id in query.all():
                pairs.add((order_id, dashboard_id))  # Changed order to match expected format
            return pairs
            
        except Exception as e:
            logger.error(f"Error getting accessible pairs for user {user_id}: {e}")
            return set()

    def get_accessible_order_pairs(self, user_id: int, include_non_actual: bool = False) -> set[int]:
        """
        Get all accessible order identifiers for a user through the Role → Company path.
        
        Logic: User → Roles → Companies → Orders.
        
        Args:
            user_id: ID of the user to get accessible orders for
            include_non_actual: Whether to include non-actual orders
        
        Returns:
            set[int]: Set of accessible order IDs
        """

        try:
            user_roles = self.get_user_roles(user_id)
            role_ids = [role.id for role in user_roles]

            if not role_ids:
                return set()

            query: BaseQuery = (
                self.session.query(Order.id)
                .join(
                    assoc_role_company,
                    Order.id_company == assoc_role_company.c.id_company,
                )
                .filter(assoc_role_company.c.id_role.in_(role_ids))
                .distinct()
            )

            if not include_non_actual:
                query = query.filter(Order.is_actual.is_(True))

            return {order_id for (order_id,) in query.all()}
        except Exception as e:
            logger.error(f"Error getting accessible orders for user {user_id}: {e}")
            return set()
