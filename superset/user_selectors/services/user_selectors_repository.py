import logging
from typing import Optional

from sqlalchemy import or_
from sqlalchemy.orm import defer
from flask_sqlalchemy import BaseQuery

from superset.extensions import db
from superset.korus_plugin.custom_models import UserSelectors
from superset.user_selectors.constants import (
    UserSelectorsOptional,
    UserSelectorsList,
    RepositorySession,
    RepositoryUpdateData
)
from superset.user_selectors.constants import QueryParams

logger = logging.getLogger(__name__)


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
