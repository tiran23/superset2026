import logging
from typing import Any, Optional

from sqlalchemy import and_, func, or_
from sqlalchemy.orm import defer
from sqlalchemy.sql.selectable import Subquery
from flask_appbuilder.security.sqla.models import User
from flask_sqlalchemy import BaseQuery

from superset.extensions import db
from superset.korus_plugin.custom_models import (
    UserSelectors,
    Company,
    Order,
    DashboardDescription,
)
from superset.models.dashboard import Dashboard
from superset.user_saves.services.filter_params import (
    FIELD_DATE,
    FIELD_FLAG,
    FIELD_TEXT,
    FilterFields,
    build_filter_condition,
)
from superset.user_saves.services.list_query import fetch_page, search_condition
from superset.user_saves.services.saves_access import SavesAccess
from superset.user_selectors.constants import (
    UserSelectorsOptional,
    UserSelectorsList,
    RepositorySession,
    RepositoryUpdateData
)
from superset.user_selectors.constants import QueryParams

logger = logging.getLogger(__name__)

USER_SAVES_SEARCH_LABELS = [
    "name", "dashboard_title", "dashboard_slug", "order_name", "company_name", "owner_username",
]


class UserSelectorsRepository:
    
    def __init__(self, session: Optional[RepositorySession] = None):
        """
        Initialize UserSelectorsRepository with database session.
        
        Args:
            session: Optional SQLAlchemy session, defaults to db.session
        """
        self.session: RepositorySession = session if session else db.session
    
    def get_by_id(self, id: int) -> UserSelectorsOptional:
        """
        Get a user selector by ID.
        
        Args:
            id: The ID of the user selector to retrieve
            
        Returns:
            UserSelectorsOptional: User selector instance or None if not found
        """
        return self.session.query(UserSelectors).filter_by(id=id).first()
    
    def get_by_name(self, name: str) -> UserSelectorsOptional:
        """
        Get a user selector by name.
        
        Args:
            name: The name of the user selector to retrieve
            
        Returns:
            UserSelectorsOptional: User selector instance or None if not found
        """
        return self.session.query(UserSelectors).filter_by(name=name).first()

    def get_by_owner_id(self, owner_id: int) -> UserSelectorsList:
        """
        Get all user selectors owned by a specific user.
        
        Args:
            owner_id: The ID of the user who owns the selectors
            
        Returns:
            UserSelectorsList: List of user selector instances owned by the user
        """
        result = self.session.query(UserSelectors).filter_by(owner_id=owner_id).all()
        
        return result


    def get_by_owner_id_with_query_params(self, owner_id: int, query_params: QueryParams) -> UserSelectorsList:
        """
        Get all user selectors owned by a specific user with query params.
        
        Args:
            owner_id: The ID of the user who owns the selectors
            query_params: Query parameters
        """
        
        query: BaseQuery = self.session.query(UserSelectors).options(
            defer(UserSelectors.selectors_value)
        ).filter_by(owner_id=owner_id)
        if query_params.get("dashboard_id") is not None:
            query = query.filter_by(dashboard_id=query_params.get("dashboard_id"))
        if query_params.get("order_id") is not None:
            query = query.filter_by(order_id=query_params.get("order_id"))
        if query_params.get("company_id") is not None:
            query = query.filter_by(company_id=query_params.get("company_id"))

        result = query.all()
        
        return result


    def get_by_data(self, data: UserSelectors) -> UserSelectorsOptional:
        """
        Get a user selector by data.
        """
        return self.session.query(UserSelectors).filter_by(
            name=data.name,
            owner_id=data.owner_id,
            company_id=data.company_id,
            dashboard_id=data.dashboard_id
        ).first()

    def get_shared_with_query_params(self, owner_id: int, query_params: QueryParams) -> UserSelectorsList:
        """
        Get all shared user selectors accessible to a user (excluding their own).
        
        Args:
            owner_id: The ID of the user to get shared selectors for
            query_params: Query parameters
            
        Returns:
            UserSelectorsList: List of shared user selector instances
        """
        query: BaseQuery = self.session.query(UserSelectors).options(
            defer(UserSelectors.selectors_value)
        ).filter(
            or_(UserSelectors.is_shared == True, UserSelectors.is_shared_internal == True),
            UserSelectors.owner_id != owner_id
        )
        if query_params.get("dashboard_id") is not None:
            query = query.filter_by(dashboard_id=query_params.get("dashboard_id"))
        if query_params.get("order_id") is not None:
            query = query.filter_by(order_id=query_params.get("order_id"))
        if query_params.get("company_id") is not None:
            query = query.filter_by(company_id=query_params.get("company_id"))

        return query.all()

    def exists(self, id: int) -> bool:
        """
        Check if a user selector exists by ID.
        
        Args:
            id: The ID of the user selector to check
            
        Returns:
            bool: True if selector exists, False otherwise
        """
        return self.session.query(UserSelectors).filter_by(id=id).first() is not None

    def create(self, user_selectors: UserSelectors) -> None:
        """
        Create a new user selector in the database.
        
        Args:
            user_selectors: The user selector instance to create
            
        Raises:
            Exception: If database operation fails
        """
        try:
            self.session.add(user_selectors)
            self.session.commit()
            logger.info("User selector created successfully: %s", user_selectors.id)
        except Exception as e:
            logger.error("Error creating user selector '%s': %s", user_selectors.id, str(e))
            self.session.rollback()
            raise e
    
    def update(self, user_selector: UserSelectors, data: RepositoryUpdateData) -> UserSelectorsOptional:
        """
        Update an existing user selector with new data.
        
        Args:
            user_selector: The user selector instance to update
            data: Dictionary containing fields to update
            
        Returns:
            UserSelectorsOptional: The updated user selector instance or None if update fails
            
        Raises:
            Exception: If database operation fails
        """
        logger.debug("Updating user selector with id: %s", user_selector.id)
        try:
            logger.debug("Updating fields: %s", list(data.keys()))
            for key, value in data.items():
                if hasattr(user_selector, key) and value is not None:
                    setattr(user_selector, key, value)
            self.session.commit()
            logger.info("User selector updated successfully: %s", user_selector.id)
            return user_selector
        except Exception as e:
            logger.error("Error updating user selector with id '%s': %s", user_selector.id, str(e))
            self.session.rollback()
            raise e
    
    def delete(self, id: int) -> None:
        """
        Delete a user selector by ID.
        
        Args:
            id: The ID of the user selector to delete
            
        Raises:
            Exception: If database operation fails
        """
        logger.debug("Deleting user selector with id: %s", id)
        try:
            user_selector = self.get_by_id(id)
            if user_selector:
                self.session.delete(user_selector)
                self.session.commit()
                logger.info("User selector deleted successfully: %s", id)
            else:
                logger.warning("User selector with id '%s' not found for deletion", id)
        except Exception as e:
            logger.error("Error deleting user selector with id '%s': %s", id, str(e))
            self.session.rollback()
            raise e
    
    def name_exists_for_owner(self, name: str, owner_id: int) -> bool:
        return self.session.query(
            self.session.query(UserSelectors)
            .filter_by(name=name, owner_id=owner_id)
            .exists()
        ).scalar()

    def get_user_saves_page(
        self,
        user_id: int,
        access: SavesAccess,
        search_string: str,
        filter_params: Optional[dict[str, Any]],
        order_by: str,
        page_number: int,
        page_size: int,
    ) -> dict[str, Any]:
        """
        Page of user selectors for "My saves": own ones and shared ones from available orders,
        with names of related entities and availability flags.

        Raises:
            FilterParamsError: invalid filter_params
        """
        is_mine = UserSelectors.owner_id == user_id
        dashboard_available = access.dashboard_available(
            UserSelectors.order_id, UserSelectors.dashboard_id
        )
        order_available = access.order_available(UserSelectors.order_id)
        company_available = access.company_available(UserSelectors.company_id)

        subquery = (
            self.session.query(
                UserSelectors.id.label("id"),
                UserSelectors.name.label("name"),
                UserSelectors.updated_at.label("updated_at"),
                UserSelectors.is_shared.label("is_shared"),
                UserSelectors.is_shared_internal.label("is_shared_internal"),
                or_(UserSelectors.is_shared, UserSelectors.is_shared_internal).label("is_any_shared"),
                is_mine.label("is_mine"),
                access.owner_display_name(User.username, UserSelectors.owner_id).label(
                    "owner_username"
                ),
                UserSelectors.dashboard_id.label("dashboard_id"),
                Dashboard.dashboard_title.label("dashboard_title"),
                Dashboard.slug.label("dashboard_slug"),
                DashboardDescription.description.label("dashboard_description"),
                # octet_length не распаковывает блоб картинки, в отличие от length
                (func.coalesce(func.octet_length(DashboardDescription.image), 0) > 0).label(
                    "dashboard_has_image"
                ),
                UserSelectors.order_id.label("order_id"),
                Order.name.label("order_name"),
                UserSelectors.company_id.label("company_id"),
                Company.name.label("company_name"),
                dashboard_available.label("dashboard_available"),
                order_available.label("order_available"),
                company_available.label("company_available"),
                and_(dashboard_available, order_available, company_available).label("available"),
            )
            .join(User, User.id == UserSelectors.owner_id)
            .join(Dashboard, Dashboard.id == UserSelectors.dashboard_id)
            .join(Order, Order.id == UserSelectors.order_id)
            .join(Company, Company.id == UserSelectors.company_id)
            .outerjoin(
                DashboardDescription,
                DashboardDescription.id_dashboard == UserSelectors.dashboard_id,
            )
            .filter(
                or_(
                    is_mine,
                    and_(
                        access.shared_visible(
                            UserSelectors.is_shared, UserSelectors.is_shared_internal
                        ),
                        order_available,
                    ),
                )
            )
            .subquery()
        )

        query = self.session.query(subquery)

        search = search_condition(subquery, USER_SAVES_SEARCH_LABELS, search_string)
        if search is not None:
            query = query.filter(search)

        condition = build_filter_condition(filter_params, self._user_saves_filter_fields(subquery))
        if condition is not None:
            query = query.filter(condition)

        return fetch_page(query, subquery, order_by, page_number, page_size)

    @staticmethod
    def _user_saves_filter_fields(subquery: Subquery) -> FilterFields:
        return {
            "name": (subquery.c.name, FIELD_TEXT),
            "dashboard": (subquery.c.dashboard_title, FIELD_TEXT),
            "slug": (subquery.c.dashboard_slug, FIELD_TEXT),
            "order": (subquery.c.order_name, FIELD_TEXT),
            "company": (subquery.c.company_name, FIELD_TEXT),
            "owner": (subquery.c.owner_username, FIELD_TEXT),
            "updated_at": (subquery.c.updated_at, FIELD_DATE),
            "is_mine": (subquery.c.is_mine, FIELD_FLAG),
            "is_shared": (subquery.c.is_shared, FIELD_FLAG),
            "is_shared_internal": (subquery.c.is_shared_internal, FIELD_FLAG),
            "available": (subquery.c.available, FIELD_FLAG),
        }
