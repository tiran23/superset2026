from datetime import datetime
from typing import Any

from marshmallow import fields, Schema, EXCLUDE, validates, ValidationError, validates_schema
from marshmallow.validate import Range

from superset.release_notes.utils import validate_date_dd_mm_yyyy

class ReleaseNotesCreateSchema(Schema):
    """Schema for creating a release note"""
    class Meta:
        unknown = EXCLUDE
    
    release_date = fields.String(required=True)
    content = fields.String(required=False, allow_none=True, missing=None)
    v_major = fields.Integer(
        required=True,
        validate=Range(min=0, error="v_major must be a positive integer")
    )
    v_minor = fields.Integer(
        required=True,
        validate=Range(min=0, error="v_minor must be a positive integer")
    )
    v_patch = fields.Integer(
        required=True,
        validate=Range(min=0, error="v_patch must be a positive integer")
    )
    v_suffix = fields.String(required=False, allow_none=True, missing="")
    
    @validates("release_date")
    def validate_release_date_format(self, value: str) -> None:
        """
        Validate that release_date is in dd-mm-yyyy format.
        
        Args:
            value: Date string to validate
            
        Raises:
            ValidationError: If date format is invalid
        """
        validate_date_dd_mm_yyyy(value)


class ReleaseNotesPatchUpdateSchema(Schema):
    """Schema for updating a release note"""
    class Meta:
        unknown = EXCLUDE

    content = fields.String(required=False, allow_none=True, missing=None)
    v_suffix = fields.String(required=False, allow_none=True, missing=None)


class ReleaseNotesGetListQuerySchema(Schema):
    """Schema for filtering release notes list."""

    class Meta:
        unknown = EXCLUDE

    release_date_eq = fields.String(required=False, allow_none=True, missing=None)
    release_date_from = fields.String(required=False, allow_none=True, missing=None)
    release_date_to = fields.String(required=False, allow_none=True, missing=None)
    v_suffix_like = fields.String(required=False, allow_none=True, missing=None)
    content_like = fields.String(required=False, allow_none=True, missing=None)

    @validates("release_date_eq")
    def validate_release_date_eq(self, value: str) -> None:
        """
        Validate release_date_eq query parameter.

        Args:
            value: Date string in dd-mm-yyyy format
        """
        if value is not None:
            validate_date_dd_mm_yyyy(value)

    @validates("release_date_from")
    def validate_release_date_from(self, value: str) -> None:
        """
        Validate release_date_from query parameter.

        Args:
            value: Date string in dd-mm-yyyy format
        """
        if value is not None:
            validate_date_dd_mm_yyyy(value)

    @validates("release_date_to")
    def validate_release_date_to(self, value: str) -> None:
        """
        Validate release_date_to query parameter.

        Args:
            value: Date string in dd-mm-yyyy format
        """
        if value is not None:
            validate_date_dd_mm_yyyy(value)

    @validates_schema
    def validate_date_params(self, data: dict, **kwargs: Any) -> None:
        """
        Validate date query parameters combinations.

        Args:
            data: Parsed query parameters
            **kwargs: Additional arguments passed by marshmallow (partial, many, etc.)

        Raises:
            ValidationError: If invalid combination or range
        """
        release_date_eq = data.get("release_date_eq")
        release_date_from = data.get("release_date_from")
        release_date_to = data.get("release_date_to")

        if release_date_eq and (release_date_from or release_date_to):
            raise ValidationError(
                "release_date_eq cannot be used together with release_date_from/release_date_to"
            )

        if release_date_from and release_date_to:
            from_dt = datetime.strptime(release_date_from, "%d-%m-%Y").date()
            to_dt = datetime.strptime(release_date_to, "%d-%m-%Y").date()
            if from_dt > to_dt:
                raise ValidationError("release_date_from cannot be greater than release_date_to")
