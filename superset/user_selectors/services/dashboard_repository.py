import logging
from typing import Optional

from superset.extensions import db
from superset.models.dashboard import Dashboard
from superset.user_selectors.constants import (
    DashboardOptional,
    RepositorySession
)

logger = logging.getLogger(__name__)


class DashboardRepository:
    
    def __init__(self, session: Optional[RepositorySession] = None):
        """
        Initialize DashboardRepository with database session.
        
        Args:
            session: Optional SQLAlchemy session, defaults to db.session
        """
        self.session: RepositorySession = session if session else db.session

    def get_by_id(self, id: int) -> DashboardOptional:
        """
        Get a dashboard by ID.
        
        Args:
            id: The ID of the dashboard to retrieve
            
        Returns:
            DashboardOptional: Dashboard instance or None if not found
        """
        return self.session.query(Dashboard).filter_by(id=id).first()
    
    def exists(self, id: int) -> bool:
        """
        Check if a dashboard exists by ID.
        
        Args:
            id: The ID of the dashboard to check
            
        Returns:
            bool: True if dashboard exists, False otherwise
        """
        return self.get_by_id(id) is not None