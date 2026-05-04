import logging
from datetime import datetime, timedelta
from typing import Optional

from superset import security_manager
from superset.extensions import db
from superset.korus_plugin.custom_models import ReleaseNotes
from superset.release_notes.services import ReleaseNotesRepository
from superset.release_notes.constants import (
    ReleaseNoteId,
    ReleaseNotesCreateData,
    ReleaseNotesList,
    ReleaseNotesQueryParams,
    ReleaseNotesUpdateData,
)
from superset.korus_plugin.exceptions import ForbiddenError, NotFoundError

logger = logging.getLogger(__name__)


class ReleaseNotesHelpers:

    def __init__(self) -> None:
        """
        Initialize ReleaseNotesHelpers with repositories and security manager.
        """
        self._session = db.session
        self.release_notes_repository = ReleaseNotesRepository(self._session)
        self._security_manager = security_manager
    
    def _can_create_release_notes(self) -> None:
        """
        Check if user has can_create_release_notes permission.

        Raises:
            ForbiddenError: If user does not have can_create_release_notes permission
        """
        if not self._security_manager.can_access("can_create_release_notes", "ReleaseNotes"):
            raise ForbiddenError("You do not have permission to create or modify release notes")

    def create_release_notes(self, data: ReleaseNotesCreateData) -> ReleaseNotes:
        """
        Create a new release note.

        Args:
            data: Dictionary containing release note data

        Returns:
            ReleaseNotes: The created release note instance

        Raises:
            ValueError: If validation fails
        """
        self._can_create_release_notes()

        parsed_release_date = self._parse_date_string(data["release_date"])
        release_note = ReleaseNotes(
            release_date=parsed_release_date,
            content=data.get("content"),
            v_major=data["v_major"],
            v_minor=data["v_minor"],
            v_patch=data["v_patch"],
            v_suffix=data.get("v_suffix", ""),
        )

        self._validate_create_release_note_by_data(release_note)

        self.release_notes_repository.create(release_note)
        result = self.release_notes_repository.get_by_id(release_note.id)
        if result is None:
            raise ValueError("Failed to create release note")
        return result
    
    def _validate_create_release_note_by_data(self, release_note: ReleaseNotes) -> None:
        """
        Validate release note data before creation.

        Args:
            release_note: Release note instance to validate

        Raises:
            ValueError: If validation fails
        """
        self.__validate_required_fields(release_note)
        self.__validate_version_uniqueness(release_note)
        self.__validate_version_increment(release_note)
        self.__validate_release_date(release_note)
    
    def _parse_date_string(self, date_str: str) -> datetime:
        """
        Parse date string from dd-mm-yyyy format to datetime object.

        Args:
            date_str: Date string in dd-mm-yyyy format

        Returns:
            datetime: Parsed datetime object

        Raises:
            ValueError: If date string cannot be parsed
        """
        try:
            day, month, year = map(int, date_str.split("-"))
            return datetime(year, month, day)
        except (ValueError, AttributeError) as e:
            raise ValueError(f"Invalid date format: {date_str}. Expected dd-mm-yyyy") from e
    
    def __validate_required_fields(self, release_note: ReleaseNotes) -> None:
        """
        Validate that all required fields are present.

        Args:
            release_note: Release note instance to validate

        Raises:
            ValueError: If required fields are missing
        """
        if release_note.release_date is None:
            raise ValueError("release_date is required")
        if release_note.v_major is None:
            raise ValueError("v_major is required")
        if release_note.v_minor is None:
            raise ValueError("v_minor is required")
        if release_note.v_patch is None:
            raise ValueError("v_patch is required")
        if release_note.v_suffix is None:
            release_note.v_suffix = ""
    
    def __validate_version_uniqueness(self, release_note: ReleaseNotes) -> None:
        """
        Validate that version combination is unique.

        Args:
            release_note: Release note instance to validate

        Raises:
            ValueError: If version combination already exists
        """
        existing = self.release_notes_repository.get_by_version(
            release_note.v_major,
            release_note.v_minor,
            release_note.v_patch,
            release_note.v_suffix
        )
        if existing:
            version_str = (
                f"{release_note.v_major}.{release_note.v_minor}.{release_note.v_patch}"
                f"{'-' + release_note.v_suffix if release_note.v_suffix else ''}"
            )
            raise ValueError(
                f"Release note with version {version_str} already exists"
            )
    
    def __validate_version_increment(self, release_note: ReleaseNotes) -> None:
        """
        Validate that version is greater than the latest version.

        Args:
            release_note: Release note instance to validate

        Raises:
            ValueError: If version is not greater than latest
        """
        latest = self.release_notes_repository.get_latest()
        if latest:
            if release_note.v_major < latest.v_major:
                raise ValueError(
                    f"New major version {release_note.v_major} must be greater than "
                    f"latest major version {latest.v_major}"
                )
            elif release_note.v_major == latest.v_major:
                if release_note.v_minor < latest.v_minor:
                    raise ValueError(
                        f"New minor version {release_note.v_minor} must be greater than "
                        f"latest minor version {latest.v_minor} for major version {latest.v_major}"
                    )
                elif release_note.v_minor == latest.v_minor:
                    if release_note.v_patch <= latest.v_patch:
                        raise ValueError(
                            f"New patch version {release_note.v_patch} must be greater than "
                            f"latest patch version {latest.v_patch} for version {latest.v_major}."
                            f"{latest.v_minor}"
                        )
    
    def __validate_release_date(self, release_note: ReleaseNotes) -> None:
        """
        Validate release date constraints.

        Args:
            release_note: Release note instance to validate

        Raises:
            ValueError: If date validation fails
        """
        current_date = datetime.now().date()
        release_date = release_note.release_date.date()
        
        if release_date > current_date:
            raise ValueError(
                f"Release date {release_date.strftime('%d-%m-%Y')} cannot be greater than current date"
            )
        
        latest_date = self.release_notes_repository.get_latest_release_date()
        if latest_date:
            latest_date_only = latest_date.date()
            if release_date < latest_date_only:
                raise ValueError(
                    f"Release date {release_date.strftime('%d-%m-%Y')} cannot be less than "
                    f"latest release date {latest_date_only.strftime('%d-%m-%Y')}"
                )

    def get_release_note_by_id(self, id: int) -> ReleaseNotes:
        """
        Get a release note by ID.

        Args:
            id: The ID of the release note to retrieve

        Returns:
            ReleaseNotes: The release note instance

        Raises:
            NotFoundError: If release note doesn't exist
        """
        self._validate_get_release_note_by_id(id)

        release_note = self.release_notes_repository.get_by_id(id)

        return release_note
    
    def _validate_get_release_note_by_id(self, id: int) -> None:
        """
        Validate that user can get the specified release note by id.

        Args:
            id: ID of the release note to retrieve

        Raises:
            NotFoundError: If release note doesn't exist
        """
        if not self.release_notes_repository.exists(id):
            raise NotFoundError("Release note with this id does not exist")
    
    def get_release_notes_list(self) -> ReleaseNotesList:
        """
        Get list of all release notes.

        Returns:
            ReleaseNotesList: List of release note instances
        """
        return self.release_notes_repository.get_all_without_content()

    def get_release_notes_list_filtered(self, query_params: ReleaseNotesQueryParams) -> ReleaseNotesList:
        """
        Get filtered list of release notes without content field.

        Args:
            query_params: Query parameters dict

        Returns:
            ReleaseNotesList: Filtered list without content field loaded
        """
        release_date_from: Optional[datetime] = None
        release_date_to: Optional[datetime] = None

        release_date_eq = query_params.get("release_date_eq")
        if release_date_eq:
            release_date_from = self._parse_date_string(release_date_eq)
            release_date_to = release_date_from + timedelta(days=1)
        else:
            date_from_str = query_params.get("release_date_from")
            date_to_str = query_params.get("release_date_to")
            if date_from_str:
                release_date_from = self._parse_date_string(date_from_str)
            if date_to_str:
                release_date_to = self._parse_date_string(date_to_str) + timedelta(days=1)

        return self.release_notes_repository.get_filtered_without_content(
            release_date_from=release_date_from,
            release_date_to=release_date_to,
            v_suffix_like=query_params.get("v_suffix_like"),
            content_like=query_params.get("content_like"),
        )
    
    def delete_release_note(self, id: ReleaseNoteId) -> None:
        """
        Delete a release note.

        Args:
            id: The ID of the release note to delete

        Raises:
            ForbiddenError: If user does not have permission to delete release notes
            NotFoundError: If release note doesn't exist
        """
        self._can_create_release_notes()

        self._validate_delete_release_note(id)

        self.release_notes_repository.delete(id)
    
    def _validate_delete_release_note(self, id: ReleaseNoteId) -> None:
        """
        Validate that release note exists before deletion.

        Args:
            id: The ID of the release note to validate

        Raises:
            NotFoundError: If release note doesn't exist
        """
        if not self.release_notes_repository.exists(id):
            raise NotFoundError(f"Release note with id: {id} does not exist")
    
    def update_release_note(self, id: ReleaseNoteId, data: ReleaseNotesUpdateData) -> ReleaseNotes:
        """
        Update an existing release note with validation.

        Args:
            id: ID of the release note to update
            data: Dictionary containing fields to update (content, v_suffix)

        Returns:
            ReleaseNotes: The updated release note instance

        Raises:
            ForbiddenError: If user does not have permission to update release notes
            NotFoundError: If release note doesn't exist
        """
        self._can_create_release_notes()
        
        self._validate_update_data(id, data)
        
        release_note = self.release_notes_repository.get_by_id(id)
        self.release_notes_repository.update(release_note, data)
        
        updated = self.release_notes_repository.get_by_id(id)
        if updated is None:
            raise ValueError("Failed to update release note")
        return updated
    
    def _validate_update_data(self, id: ReleaseNoteId, data: ReleaseNotesUpdateData) -> None:
        """
        Validate update data for release note.

        Args:
            id: ID of the release note to update
            data: Dictionary containing fields to update

        Raises:
            NotFoundError: If release note doesn't exist
            ValueError: If version combination already exists
        """
        
        release_note = self.release_notes_repository.get_by_id(id)
        if release_note is None:
            raise NotFoundError("Release note with this id does not exist")
        
        v_suffix: Optional[str] = data.get("v_suffix")
        if v_suffix is not None:
            existing = self.release_notes_repository.get_by_version(
                release_note.v_major,
                release_note.v_minor,
                release_note.v_patch,
                v_suffix
            )
            if existing and existing.id != id:
                version_str = (
                    f"{release_note.v_major}.{release_note.v_minor}.{release_note.v_patch}"
                    f"{'-' + v_suffix if v_suffix else ''}"
                )
                raise ValueError(
                    f"Release note with version {version_str} already exists"
                )
            
    def get_latest_release_note(self) -> ReleaseNotes:
        """
        Get latest release note by version.

        Returns:
            ReleaseNotes: The release note instance

        """
        latest = self.release_notes_repository.get_latest()
        if latest:
            return latest
        else:
            raise ValueError(
                f"Cant find latest release note"
            )
