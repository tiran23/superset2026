from typing import Dict, List, Optional, Any, TypedDict

from sqlalchemy.orm import Session

from superset.korus_plugin.custom_models import ReleaseNotes

RepositorySession = Session

ReleaseNotesOptional = Optional[ReleaseNotes]
ReleaseNotesList = List[ReleaseNotes]

RepositoryUpdateData = Dict[str, Any]

# Basic types for ReleaseNotes
ReleaseNoteId = int


class ReleaseNotesCreateData(TypedDict):
    """
    Create request payload for release notes.

    Note:
        `release_date` is expected as a string in dd-mm-yyyy format and is parsed
        into a datetime inside helpers.
    """

    release_date: str
    content: Optional[str]
    v_major: int
    v_minor: int
    v_patch: int
    v_suffix: str


class ReleaseNotesUpdateData(TypedDict, total=False):
    """
    Patch request payload for release notes.

    Only `content` and `v_suffix` are allowed to be updated.
    """

    content: Optional[str]
    v_suffix: Optional[str]


class ReleaseNotesQueryParams(TypedDict, total=False):
    """
    Query parameters supported by release notes list endpoint.

    All date values are expected in dd-mm-yyyy format.
    """

    release_date_eq: Optional[str]
    release_date_from: Optional[str]
    release_date_to: Optional[str]
    v_suffix_like: Optional[str]
    content_like: Optional[str]

