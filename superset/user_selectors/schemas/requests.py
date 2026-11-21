from marshmallow import fields, Schema, EXCLUDE, validate

from superset.user_saves.constants import DEFAULT_ORDER_BY, USER_SELECTORS_ORDER_BY
from superset.user_saves.schemas import UserSavesListBodySchema


class UserSelectorsCreateSchema(Schema):
    """Schema for creating a favourite"""
    class Meta:
        unknown = EXCLUDE
    
    name = fields.String(required=True)
    company_id = fields.Integer(required=True)
    order_id = fields.Integer(required=True)
    dashboard_id = fields.Integer(required=True)
    selectors_value = fields.Dict(required=True)

class UserSelectorsPatchUpdateSchema(Schema):
    """Schema for updating a user selector"""
    class Meta:
        unknown = EXCLUDE

    name = fields.String(required=False, allow_none=True, missing=None)
    selectors_value = fields.Dict(required=False, allow_none=True, missing=None)

class UserSelectorsDeleteSchema(Schema):
    """Schema for deleting a user selector"""
    class Meta:
        unknown = EXCLUDE

    ids = fields.List(fields.Integer(), required=True)

class UserSelectorsShareAllSchema(Schema):
    """Schema for sharing a user selector externally"""
    class Meta:
        unknown = EXCLUDE

    ids = fields.List(fields.Integer(), required=True)
    is_shared = fields.Boolean(required=True)

class UserSelectorsShareIntSchema(Schema):
    """Schema for sharing a user selector internally"""
    class Meta:
        unknown = EXCLUDE

    ids = fields.List(fields.Integer(), required=True)
    is_shared_internal = fields.Boolean(required=True)

class UserSelectorsGetListQuerySchema(Schema):
    """Schema for getting a list of user selectors"""
    class Meta:
        unknown = EXCLUDE

    dashboard_id = fields.Integer(required=False, allow_none=True, missing=None)
    order_id = fields.Integer(required=False, allow_none=True, missing=None)
    company_id = fields.Integer(required=False, allow_none=True, missing=None)

class UserSelectorsListBodySchema(UserSavesListBodySchema):
    """Body of "My saves" list for user selectors"""
    order_by = fields.String(
        required=False,
        missing=DEFAULT_ORDER_BY,
        validate=validate.OneOf(USER_SELECTORS_ORDER_BY),
    )

class UserSelectorsCopyTypeSchema(Schema):
    """Schema for copy/deep_copy request body"""
    copy_type = fields.String(required=False, missing="mine", validate=validate.OneOf(["mine", "shared"]))

    class Meta:
        ordered = True
