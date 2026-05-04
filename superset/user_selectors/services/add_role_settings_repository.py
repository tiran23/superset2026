from typing import Optional

from superset.extensions import db
from superset.korus_plugin.custom_models import AddRoleSettings
from superset.user_selectors.constants import (
    AddRoleSettingsOptional,
    RepositorySession
)


class AddRoleSettingsRepository:
    def __init__(self, session: Optional[RepositorySession] = None):
        """
        Initialize AddRoleSettingsRepository with database session.
        
        Args:
            session: Optional SQLAlchemy session, defaults to db.session
        """
        self.session: RepositorySession = session if session else db.session

    def get_by_role_id(self, role_id: int) -> AddRoleSettingsOptional:
        """
        Get role settings by role ID.
        
        Args:
            role_id: The ID of the role to get settings for
            
        Returns:
            AddRoleSettingsOptional: Role settings instance or None if not found
        """
        return self.session.query(AddRoleSettings).filter_by(id=role_id).first()