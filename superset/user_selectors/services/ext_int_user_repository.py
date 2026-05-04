from typing import Optional

from superset.extensions import db
from superset.korus_plugin.custom_models import ExtIntUser
from superset.user_selectors.constants import (
    RepositorySession
)


class ExtIntUserRepository:
    def __init__(self, session: Optional[RepositorySession] = None):
        """
        Initialize ExtIntUserRepository with database session.
        
        Args:
            session: Optional SQLAlchemy session, defaults to db.session
        """
        self.session: RepositorySession = session if session else db.session

    def get_by_id(self, id: int) -> ExtIntUser:
        """
        Get ExtIntUser by ID.

        Args:
            id: The ID of the ExtIntUser to get
            
        Returns:
            ExtIntUser: ExtIntUser instance or None if not found
        """
        return self.session.query(ExtIntUser).filter_by(id=id).first()