from marshmallow import fields, Schema

from superset.user_saves.schemas import (
    UserSavesDashboardSchema,
    UserSavesItemSchema,
    UserSavesPageSchema,
)


class UserSelectorsResponseSchema(Schema):
    """Schema for Favourites response"""
    id = fields.Integer()
    name = fields.String()
    updated_at = fields.DateTime()
    company_id = fields.Integer()
    order_id = fields.Integer()
    dashboard_id = fields.Integer()
    owner_id = fields.Integer()
    is_shared = fields.Boolean()
    is_shared_internal = fields.Boolean()
    selectors_value = fields.Dict()

    class Meta:
        ordered = True

class UserSelectorsGetListResponseSchema(Schema):
    """Schema for getting a list of user selectors"""
    id = fields.Integer()
    name = fields.String()
    updated_at = fields.DateTime()
    contain_dynamic = fields.Boolean()
    custom_product_ids = fields.List(fields.Integer())
    is_mine = fields.Boolean()
    is_shared = fields.Boolean()
    is_shared_internal = fields.Boolean()
    owner_username = fields.String()

    class Meta:
        ordered = True

class UserSelectorsGetListResponseWithCanCreateSchema(Schema):
    """Schema for getting a list of user selectors with can_create field"""
    result = fields.List(fields.Nested(UserSelectorsGetListResponseSchema))
    can_create = fields.Boolean()
    created_count = fields.Integer()
    available_custom_count = fields.Integer()
    set_limit = fields.Integer()

    class Meta:
        ordered = True

class UserSelectorsErrorSchema(Schema):
    """Schema for error response"""
    id = fields.Integer(required=True)
    error_message = fields.String(required=False)

    class Meta:
        ordered = True


class UserSelectorsDeleteResponseSchema(Schema):
    """Schema for deleting a user selector"""
    deleted_ids = fields.List(fields.Integer())
    errors = fields.List(fields.Nested(UserSelectorsErrorSchema))

    class Meta:
        ordered = True

class UserSelectorsShareResponseSchema(Schema):
    """Schema for sharing a user selector"""
    shared_ids = fields.List(fields.Integer())
    errors = fields.List(fields.Nested(UserSelectorsErrorSchema))

    class Meta:
        ordered = True

class UserSelectorsListItemSchema(UserSavesItemSchema):
    """Card of a user selector on "My saves" page"""
    dashboard = fields.Nested(UserSavesDashboardSchema)

class UserSelectorsListPageSchema(UserSavesPageSchema):
    """Page of user selectors on "My saves" page"""
    result = fields.List(fields.Nested(UserSelectorsListItemSchema))
