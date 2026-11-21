from marshmallow import fields, Schema, EXCLUDE, validate

from superset.user_custom_selectors.constants import UserCustomSelectorsValueType
from superset.user_saves.constants import DEFAULT_ORDER_BY, USER_CUSTOM_SELECTORS_ORDER_BY
from superset.user_saves.schemas import UserSavesListBodySchema


class UserCustomSelectorsCreateSchema(Schema):
    """Schema for creating a favourite"""
    class Meta:
        unknown = EXCLUDE
    
    name = fields.String(required=True)
    company_id = fields.Integer(required=True)
    order_id = fields.Integer(required=True)
    selectors_value = fields.Dict(required=True)
    value_type = fields.Enum(UserCustomSelectorsValueType, required=True)

class UserCustomSelectorsGetListQuerySchema(Schema):
    """Schema for getting a list of user custom selectors"""
    class Meta:
        unknown = EXCLUDE

    order_id = fields.Integer(required=True)
    company_id = fields.Integer(required=True)
    value_type = fields.Enum(UserCustomSelectorsValueType, required=True)

class UserCustomSelectorsPatchUpdateSchema(Schema):
    """Schema for updating a user custom selector"""
    class Meta:
        unknown = EXCLUDE

    name = fields.String(required=False, allow_none=True, missing=None)
    selectors_value = fields.Dict(required=False, allow_none=True, missing=None)

class UserCustomSelectorsDeleteSchema(Schema):
    """Schema for deleting a user custom selector"""
    class Meta:
        unknown = EXCLUDE

    ids = fields.List(fields.Integer(), required=True)

class UserCustomSelectorsShareAllSchema(Schema):
    """Schema for sharing a user custom selector externally"""
    class Meta:
        unknown = EXCLUDE

    ids = fields.List(fields.Integer(), required=True)
    is_shared = fields.Boolean(required=True)

class UserCustomSelectorsShareIntSchema(Schema):
    """Schema for sharing a user custom selector internally"""
    class Meta:
        unknown = EXCLUDE

    ids = fields.List(fields.Integer(), required=True)
    is_shared_internal = fields.Boolean(required=True)

class UserCustomSelectorsCopyTypeSchema(Schema):
    """Schema for copy/deep_copy request body"""
    copy_type = fields.String(required=False, missing="mine", validate=validate.OneOf(["mine", "shared"]))

    class Meta:
        ordered = True

class UserCustomSelectorsListBodySchema(UserSavesListBodySchema):
    """Body of "My saves" list for user custom selectors"""
    order_by = fields.String(
        required=False,
        missing=DEFAULT_ORDER_BY,
        validate=validate.OneOf(USER_CUSTOM_SELECTORS_ORDER_BY),
    )