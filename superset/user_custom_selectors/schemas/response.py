from marshmallow import fields, Schema

from superset.user_custom_selectors.constants import UserCustomSelectorsValueType
from superset.user_saves.schemas import UserSavesItemSchema, UserSavesPageSchema


class UserCustomSelectorsResponseSchema(Schema):
    """Schema for Favourites response"""
    id = fields.Integer()
    name = fields.String()
    updated_at = fields.DateTime()
    company_id = fields.Integer()
    order_id = fields.Integer()
    owner_id = fields.Integer()
    is_shared = fields.Boolean()
    is_shared_internal = fields.Boolean()
    selectors_value = fields.Dict()
    value_type = fields.Enum(UserCustomSelectorsValueType)

    class Meta:
        ordered = True


class UserCustomSelectorsGetListResponseSchema(Schema):
    """Schema for getting a list of user custom selectors"""
    id = fields.Integer()
    name = fields.String()
    updated_at = fields.DateTime()
    contain_dynamic = fields.Boolean()
    custom_product_ids = fields.List(fields.Integer())
    value_count = fields.String()
    is_mine = fields.Boolean()
    is_shared = fields.Boolean()
    is_shared_internal = fields.Boolean()
    owner_username = fields.String()
    value_type = fields.Enum(UserCustomSelectorsValueType)

    class Meta:
        ordered = True


class UserCustomSelectorsGetListResponseWithCanCreateSchema(Schema):
    """Schema for getting a list of user custom selectors with can_create field"""
    result = fields.List(fields.Nested(UserCustomSelectorsGetListResponseSchema))
    can_create = fields.Boolean()
    created_count = fields.Integer()
    available_custom_count = fields.Integer()
    set_limit = fields.Integer()

    class Meta:
        ordered = True

class UserCustomSelectorsErrorSchema(Schema):
    """Schema for error response for user custom selectors"""
    id = fields.Integer(required=True)
    error_message = fields.String(required=False)

    class Meta:
        ordered = True


class UserCustomSelectorsDeleteResponseSchema(Schema):
    """Schema for deleting a user custom selector"""
    deleted_ids = fields.List(fields.Integer())
    errors = fields.List(fields.Nested(UserCustomSelectorsErrorSchema))

    class Meta:
        ordered = True

class UserCustomSelectorsShareResponseSchema(Schema):
    """Schema for sharing a user custom selector"""
    shared_ids = fields.List(fields.Integer())
    errors = fields.List(fields.Nested(UserCustomSelectorsErrorSchema))

    class Meta:
        ordered = True

class UserCustomSelectorsListItemSchema(UserSavesItemSchema):
    """Card of a user custom selector on "My saves" page"""
    value_type = fields.String()

class UserCustomSelectorsListPageSchema(UserSavesPageSchema):
    """Page of user custom selectors on "My saves" page"""
    result = fields.List(fields.Nested(UserCustomSelectorsListItemSchema))