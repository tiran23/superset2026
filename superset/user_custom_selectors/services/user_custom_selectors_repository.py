import logging
from typing import Any, Optional

from sqlalchemy import and_, case, or_
from sqlalchemy.sql.selectable import Subquery
from flask_appbuilder.security.sqla.models import User
from flask_sqlalchemy import BaseQuery

from superset.extensions import db
from superset.korus_plugin.custom_models import UserCustomSelectors, Company, Order
from superset.user_custom_selectors.constants import (
    QueryParams,
    RepositorySession,
    RepositoryUpdateData,
    UserCustomSelectorsList,
    UserCustomSelectorsOptional,
    UserCustomSelectorsValueType,
)
from superset.user_saves.services.filter_params import (
    FIELD_DATE,
    FIELD_ENUM,
    FIELD_FLAG,
    FIELD_TEXT,
    FilterFields,
    build_filter_condition,
)
from superset.user_saves.services.list_query import fetch_page, search_condition
from superset.user_saves.services.saves_access import SavesAccess

logger = logging.getLogger(__name__)

USER_SAVES_SEARCH_LABELS = ["name", "order_name", "company_name", "owner_username"]

VALUE_TYPE_ORDER = [
    UserCustomSelectorsValueType.PRODUCT,
    UserCustomSelectorsValueType.PRODUCT_100,
    UserCustomSelectorsValueType.MARKET,
    UserCustomSelectorsValueType.MARKET_100,
    UserCustomSelectorsValueType.PERIOD,
]


class UserCustomSelectorsRepository:
    
    def __init__(self, session: Optional[RepositorySession] = None):
        """
        Initialize UserSelectorsRepository with database session.
        
        Args:
            session: Optional SQLAlchemy session, defaults to db.session
        """
        self.session: RepositorySession = session if session else db.session
    
    def get_by_id(self, id: int) -> UserCustomSelectorsOptional:
        """
        Get a user selector by ID.
        
        Args:
            id: The ID of the user selector to retrieve
            
        Returns:
            UserCustomSelectorsOptional: User selector instance or None if not found
        """
        return self.session.query(UserCustomSelectors).filter_by(id=id).first()
    
    def get_by_name(self, name: str) -> UserCustomSelectorsOptional:
        """
        Get a user selector by name.
        
        Args:
            name: The name of the user selector to retrieve
            
        Returns:
            UserCustomSelectorsOptional: User selector instance or None if not found
        """
        return self.session.query(UserCustomSelectors).filter_by(name=name).first()

    def get_by_owner_id(self, owner_id: int) -> UserCustomSelectorsList:
        """
        Get all user custom selectors owned by a specific user.
        
        Args:
            owner_id: The ID of the user who owns the selectors
            
        Returns:
            UserCustomSelectorsList: List of user custom selector instances owned by the user
        """
        result = self.session.query(UserCustomSelectors).filter_by(owner_id=owner_id).all()
        
        return result


    def get_by_owner_id_with_query_params(self, owner_id: int, query_params: QueryParams) -> UserCustomSelectorsList:
        """
        Get all user custom selectors owned by a specific user with query params.
        
        Args:
            owner_id: The ID of the user who owns the selectors
            query_params: Query parameters
        """
        
        query: BaseQuery = self.session.query(UserCustomSelectors).filter_by(owner_id=owner_id)
        if query_params.get("order_id") is not None:
            query = query.filter_by(order_id=query_params.get("order_id"))
        if query_params.get("company_id") is not None:
            query = query.filter_by(company_id=query_params.get("company_id"))
        if query_params.get("value_type") is not None:
            query = query.filter_by(value_type=query_params.get("value_type"))

        result = query.all()
        
        return result


    def get_by_data(self, data: UserCustomSelectors) -> UserCustomSelectorsOptional:
        """
        Get a user custom selector by data.
        """
        return self.session.query(UserCustomSelectors).filter_by(
            name=data.name,
            owner_id=data.owner_id,
            company_id=data.company_id,
            order_id=data.order_id,
            value_type=data.value_type
        ).first()

    def get_shared_with_query_params(self, owner_id: int, query_params: QueryParams) -> UserCustomSelectorsList:
        """
        Get all shared user custom selectors accessible to a user (excluding their own).
        
        Args:
            owner_id: The ID of the user to get shared selectors for
            query_params: Query parameters
            
        Returns:
            UserCustomSelectorsList: List of shared user custom selector instances
        """
        query: BaseQuery = self.session.query(UserCustomSelectors).filter(
            or_(UserCustomSelectors.is_shared == True, UserCustomSelectors.is_shared_internal == True),
            UserCustomSelectors.owner_id != owner_id
        )
        if query_params.get("order_id") is not None:
            query = query.filter_by(order_id=query_params.get("order_id"))
        if query_params.get("company_id") is not None:
            query = query.filter_by(company_id=query_params.get("company_id"))
        if query_params.get("value_type") is not None:
            query = query.filter_by(value_type=query_params.get("value_type"))

        return query.all()

    def exists(self, id: int) -> bool:
        """
        Check if a user custom selector exists by ID.
        
        Args:
            id: The ID of the user custom selector to check
            
        Returns:
            bool: True if selector exists, False otherwise
        """
        return self.session.query(UserCustomSelectors).filter_by(id=id).first() is not None

    def create(self, user_custom_selectors: UserCustomSelectors) -> None:
        """
        Create a new user custom selector in the database.
        
        Args:
            user_custom_selectors: The user custom selector instance to create
            
        Raises:
            Exception: If database operation fails
        """
        try:
            self.session.add(user_custom_selectors)
            self.session.commit()
            logger.info("User custom selector created successfully: %s", user_custom_selectors.id)
        except Exception as e:
            logger.error("Error creating user custom selector '%s': %s", user_custom_selectors.id, str(e))
            self.session.rollback()
            raise e
    
    def update(self, user_custom_selector: UserCustomSelectors, data: RepositoryUpdateData) -> UserCustomSelectorsOptional:
        """
        Update an existing user custom selector with new data.
        
        Args:
            user_custom_selector: The user custom selector instance to update
            data: Dictionary containing fields to update
            
        Returns:
            UserCustomSelectorsOptional: The updated user custom selector instance or None if update fails
            
        Raises:
            Exception: If database operation fails
        """
        logger.debug("Updating user custom selector with id: %s", user_custom_selector.id)
        try:
            logger.debug("Updating fields: %s", list(data.keys()))
            for key, value in data.items():
                if hasattr(user_custom_selector, key) and value is not None:
                    setattr(user_custom_selector, key, value)
            self.session.commit()
            logger.info("User custom selector updated successfully: %s", user_custom_selector.id)
            return user_custom_selector
        except Exception as e:
            logger.error("Error updating user custom selector with id '%s': %s", user_custom_selector.id, str(e))
            self.session.rollback()
            raise e
    
    def delete(self, id: int) -> None:
        """
        Delete a user custom selector by ID.
        
        Args:
            id: The ID of the user custom selector to delete
            
        Raises:
            Exception: If database operation fails
        """
        logger.debug("Deleting user custom selector with id: %s", id)
        try:
            user_custom_selector = self.get_by_id(id)
            if user_custom_selector:
                self.session.delete(user_custom_selector)
                self.session.commit()
                logger.info("User custom selector deleted successfully: %s", id)
            else:
                logger.warning("User custom selector with id '%s' not found for deletion", id)
        except Exception as e:
            logger.error("Error deleting user custom selector with id '%s': %s", id, str(e))
            self.session.rollback()
            raise e

    def name_exists_for_owner(self, name: str, owner_id: int) -> bool:
        return self.session.query(
            self.session.query(UserCustomSelectors)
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
        Page of user custom selectors for "My saves": own ones and shared ones from
        available orders, with names of related entities and availability flags.

        Raises:
            FilterParamsError: invalid filter_params
        """
        is_mine = UserCustomSelectors.owner_id == user_id
        order_available = access.order_available(UserCustomSelectors.order_id)
        company_available = access.company_available(UserCustomSelectors.company_id)

        subquery = (
            self.session.query(
                UserCustomSelectors.id.label("id"),
                UserCustomSelectors.name.label("name"),
                UserCustomSelectors.updated_at.label("updated_at"),
                UserCustomSelectors.is_shared.label("is_shared"),
                UserCustomSelectors.is_shared_internal.label("is_shared_internal"),
                or_(
                    UserCustomSelectors.is_shared, UserCustomSelectors.is_shared_internal
                ).label("is_any_shared"),
                is_mine.label("is_mine"),
                access.owner_display_name(User.username, UserCustomSelectors.owner_id).label(
                    "owner_username"
                ),
                UserCustomSelectors.value_type.label("value_type"),
                # порядок как у чипов на странице, а не как в enum базы
                case(
                    {value_type: index for index, value_type in enumerate(VALUE_TYPE_ORDER)},
                    value=UserCustomSelectors.value_type,
                ).label("value_type_order"),
                UserCustomSelectors.order_id.label("order_id"),
                Order.name.label("order_name"),
                UserCustomSelectors.company_id.label("company_id"),
                Company.name.label("company_name"),
                order_available.label("order_available"),
                company_available.label("company_available"),
                and_(order_available, company_available).label("available"),
            )
            .join(User, User.id == UserCustomSelectors.owner_id)
            .join(Order, Order.id == UserCustomSelectors.order_id)
            .join(Company, Company.id == UserCustomSelectors.company_id)
            .filter(
                or_(
                    is_mine,
                    and_(
                        access.shared_visible(
                            UserCustomSelectors.is_shared, UserCustomSelectors.is_shared_internal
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
            "order": (subquery.c.order_name, FIELD_TEXT),
            "company": (subquery.c.company_name, FIELD_TEXT),
            "owner": (subquery.c.owner_username, FIELD_TEXT),
            "value_type": (
                subquery.c.value_type,
                FIELD_ENUM,
                {value_type.value: value_type for value_type in UserCustomSelectorsValueType},
            ),
            "updated_at": (subquery.c.updated_at, FIELD_DATE),
            "is_mine": (subquery.c.is_mine, FIELD_FLAG),
            "is_shared": (subquery.c.is_shared, FIELD_FLAG),
            "is_shared_internal": (subquery.c.is_shared_internal, FIELD_FLAG),
            "available": (subquery.c.available, FIELD_FLAG),
        }
