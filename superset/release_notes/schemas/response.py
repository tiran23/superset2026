from datetime import datetime

from marshmallow import fields, Schema

class ReleaseNotesListResponseSchema(Schema):
    """Schema for Release Notes list response without content"""
    id = fields.Integer()
    release_date = fields.Method("format_release_date")
    v_major = fields.Integer()
    v_minor = fields.Integer()
    v_patch = fields.Integer()
    v_suffix = fields.String()

    class Meta:
        ordered = True
    
    def format_release_date(self, obj) -> str:
        """
        Format release date to dd-mm-yyyy format.
        
        Args:
            obj: ReleaseNotes instance
            
        Returns:
            str: Formatted date string or None
        """
        if obj.release_date:
            date_obj = obj.release_date
            if isinstance(date_obj, datetime):
                return date_obj.strftime("%d-%m-%Y")
        return None

class ReleaseNotesResponseSchema(ReleaseNotesListResponseSchema):
    """Schema for Release Notes response"""
    content = fields.String()

class ReleaseNotesLastVersionResponseSchema(Schema):
    """Schema for Last release note version response """
    v_major = fields.Integer(load_only=True)
    v_minor = fields.Integer(load_only=True)
    v_patch = fields.Integer(load_only=True)
    v_suffix = fields.String(load_only=True)
    version = fields.Method("format_release_version")

    def format_release_version(self, obj) -> str:
        """
        Format release version to major.minor.patch-suffix format.
        
        Args:
            obj: ReleaseNotes instance
            
        Returns:
            str: Formatted version string or None
        """
        if all(v is not None for v in (obj.v_major, obj.v_minor, obj.v_patch)):
            version = f"{obj.v_major}.{obj.v_minor}.{obj.v_patch}"
            suffix = f"-{obj.v_suffix}" if obj.v_suffix else ""
            return f"{version}{suffix}"

        return None

