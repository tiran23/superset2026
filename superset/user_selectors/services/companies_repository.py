import logging
from typing import Optional

from superset.extensions import db
from superset.korus_plugin.custom_models import Company
from superset.user_selectors.constants import (
    CompanyOptional,
    RepositorySession
)

logger = logging.getLogger(__name__)


class CompaniesRepository:
    
    def __init__(self, session: Optional[RepositorySession] = None):
        """
        Initialize CompaniesRepository with database session.
        
        Args:
            session: Optional SQLAlchemy session, defaults to db.session
        """
        self.session: RepositorySession = session if session else db.session

    def get_by_id(self, id: int) -> CompanyOptional:
        """
        Get a company by ID.
        
        Args:
            id: The ID of the company to retrieve
            
        Returns:
            CompanyOptional: Company instance or None if not found
        """
        return self.session.query(Company).filter_by(id=id).first()
    
    def exists(self, id: int) -> bool:
        """
        Check if a company exists by ID.
        
        Args:
            id: The ID of the company to check
            
        Returns:
            bool: True if company exists, False otherwise
        """
        return self.get_by_id(id) is not None