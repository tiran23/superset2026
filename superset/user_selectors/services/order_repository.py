import logging
from typing import Optional

from superset.extensions import db
from superset.korus_plugin.custom_models import Order
from superset.user_selectors.constants import (
    OrderOptional,
    RepositorySession
)

logger = logging.getLogger(__name__)


class OrderRepository:
    
    def __init__(self, session: Optional[RepositorySession] = None):
        """
        Initialize OrderRepository with database session.
        
        Args:
            session: Optional SQLAlchemy session, defaults to db.session
        """
        self.session: RepositorySession = session if session else db.session

    def get_by_id(self, id: int) -> OrderOptional:
        """
        Get an order by ID.
        
        Args:
            id: The ID of the order to retrieve
            
        Returns:
            OrderOptional: Order instance or None if not found
        """
        return self.session.query(Order).filter_by(id=id).first()
    
    def exists(self, id: int) -> bool:
        """
        Check if an order exists by ID.
        
        Args:
            id: The ID of the order to check
            
        Returns:
            bool: True if order exists, False otherwise
        """
        return self.get_by_id(id) is not None