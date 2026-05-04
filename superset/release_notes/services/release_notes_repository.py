import logging
from datetime import datetime
from typing import Optional

from sqlalchemy import desc, func
from sqlalchemy.orm import defer

from superset.extensions import db
from superset.korus_plugin.custom_models import ReleaseNotes
from superset.release_notes.constants import (
    ReleaseNotesList,
    ReleaseNotesOptional,
    RepositorySession,
    RepositoryUpdateData,
)

logger = logging.getLogger(__name__)


class ReleaseNotesRepository:
    
    def __init__(self, session: Optional[RepositorySession] = None):
        """
        Initialize ReleaseNotesRepository with database session.
        
        Args:
            session: Optional SQLAlchemy session, defaults to db.session
        """
        self.session: RepositorySession = session if session else db.session
    
    def get_by_id(self, id: int) -> ReleaseNotesOptional:
        """
        Get a release note by ID.
        
        Args:
            id: The ID of the release note to retrieve
            
        Returns:
            ReleaseNotesOptional: Release note instance or None if not found
        """
        return self.session.query(ReleaseNotes).filter_by(id=id).first()
    
    def get_all(self) -> ReleaseNotesList:
        """
        Get all release notes.
        
        Returns:
            ReleaseNotesList: List of all release note instances
        """
        return self.session.query(ReleaseNotes).order_by(
            desc(ReleaseNotes.release_date),
            desc(ReleaseNotes.v_major),
            desc(ReleaseNotes.v_minor),
            desc(ReleaseNotes.v_patch)
        ).all()
    
    def get_all_without_content(self) -> ReleaseNotesList:
        """
        Get all release notes without loading content field.
        
        Returns:
            ReleaseNotesList: List of all release note instances without content field loaded
        """
        return self.session.query(ReleaseNotes).options(
            defer(ReleaseNotes.content)
        ).order_by(
            desc(ReleaseNotes.release_date),
            desc(ReleaseNotes.v_major),
            desc(ReleaseNotes.v_minor),
            desc(ReleaseNotes.v_patch)
        ).all()

    def get_filtered_without_content(
        self,
        release_date_from: Optional[datetime],
        release_date_to: Optional[datetime],
        v_suffix_like: Optional[str],
        content_like: Optional[str],
    ) -> ReleaseNotesList:
        """
        Get release notes list with optional filters, without loading content field.

        Args:
            release_date_from: Inclusive lower bound for release_date (datetime at start of day)
            release_date_to: Exclusive upper bound for release_date (datetime at start of next day)
            v_suffix_like: Case-insensitive substring match for v_suffix
            content_like: Case-insensitive substring match for content

        Returns:
            ReleaseNotesList: List of release note instances without content field loaded
        """
        query = self.session.query(ReleaseNotes).options(defer(ReleaseNotes.content))

        if release_date_from is not None:
            query = query.filter(ReleaseNotes.release_date >= release_date_from)
        if release_date_to is not None:
            query = query.filter(ReleaseNotes.release_date < release_date_to)
        if v_suffix_like:
            query = query.filter(
                func.lower(ReleaseNotes.v_suffix).like(f"%{v_suffix_like.lower()}%")
            )
        if content_like:
            query = query.filter(
                func.lower(ReleaseNotes.content).like(f"%{content_like.lower()}%")
            )

        return query.order_by(
            desc(ReleaseNotes.release_date),
            desc(ReleaseNotes.v_major),
            desc(ReleaseNotes.v_minor),
            desc(ReleaseNotes.v_patch)
        ).all()

    def get_by_version(
        self, v_major: int, v_minor: int, v_patch: int, v_suffix: str
    ) -> ReleaseNotesOptional:
        """
        Get a release note by version components.
        
        Args:
            v_major: Major version number
            v_minor: Minor version number
            v_patch: Patch version number
            v_suffix: Version suffix
            
        Returns:
            ReleaseNotesOptional: Release note instance or None if not found
        """
        return self.session.query(ReleaseNotes).filter_by(
            v_major=v_major,
            v_minor=v_minor,
            v_patch=v_patch,
            v_suffix=v_suffix
        ).first()
    
    def get_latest(self) -> ReleaseNotesOptional:
        """
        Get the latest release note by version.
        
        Returns:
            ReleaseNotesOptional: Latest release note instance or None if no releases exist
        """
        return self.session.query(ReleaseNotes).order_by(
            ReleaseNotes.v_major.desc(),
            ReleaseNotes.v_minor.desc(),
            ReleaseNotes.v_patch.desc()
        ).first()
    
    def get_latest_release_date(self) -> Optional[datetime]:
        """
        Get the latest release date.
        
        Returns:
            Optional[datetime]: Latest release date or None if no releases exist
        """
        latest = self.session.query(ReleaseNotes).order_by(
            ReleaseNotes.release_date.desc()
        ).first()
        return latest.release_date if latest else None
    
    def exists(self, id: int) -> bool:
        """
        Check if a release note exists by ID.
        
        Args:
            id: The ID of the release note to check
            
        Returns:
            bool: True if release note exists, False otherwise
        """
        return self.session.query(ReleaseNotes).filter_by(id=id).first() is not None

    def create(self, release_note: ReleaseNotes) -> None:
        """
        Create a new release note in the database.
        
        Args:
            release_note: The release note instance to create
            
        Raises:
            Exception: If database operation fails
        """
        try:
            self.session.add(release_note)
            self.session.commit()
            logger.info("Release note created successfully: %s", release_note.id)
        except Exception as e:
            logger.error("Error creating release note '%s': %s", release_note.id, str(e))
            self.session.rollback()
            raise e
    
    def update(self, release_note: ReleaseNotes, data: RepositoryUpdateData) -> ReleaseNotesOptional:
        """
        Update an existing release note with new data.
        
        Args:
            release_note: The release note instance to update
            data: Dictionary containing fields to update
            
        Returns:
            ReleaseNotesOptional: The updated release note instance or None if update fails
            
        Raises:
            Exception: If database operation fails
        """
        logger.debug("Updating release note with id: %s", release_note.id)
        try:
            logger.debug("Updating fields: %s", list(data.keys()))
            for key, value in data.items():
                if hasattr(release_note, key) and value is not None:
                    setattr(release_note, key, value)
            self.session.commit()
            logger.info("Release note updated successfully: %s", release_note.id)
            return release_note
        except Exception as e:
            logger.error("Error updating release note with id '%s': %s", release_note.id, str(e))
            self.session.rollback()
            raise e
    
    def delete(self, id: int) -> None:
        """
        Delete a release note by ID.
        
        Args:
            id: The ID of the release note to delete
            
        Raises:
            Exception: If database operation fails
        """
        logger.debug("Deleting release note with id: %s", id)
        try:
            release_note = self.get_by_id(id)
            if release_note:
                self.session.delete(release_note)
                self.session.commit()
                logger.info("Release note deleted successfully: %s", id)
            else:
                logger.warning("Release note with id '%s' not found for deletion", id)
        except Exception as e:
            logger.error("Error deleting release note with id '%s': %s", id, str(e))
            self.session.rollback()
            raise e
