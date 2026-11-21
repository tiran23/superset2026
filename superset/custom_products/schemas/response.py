from marshmallow import fields, Schema, EXCLUDE
from superset.custom_products.constants import CustomProductsValueType
from superset.user_saves.schemas import UserSavesItemSchema, UserSavesPageSchema


class CustomProductsResponseSchema(Schema):
    class Meta:
        ordered = True

    id = fields.Integer()
    name = fields.String()
    updated_at = fields.DateTime()
    company_id = fields.Integer()
    order_id = fields.Integer()
    owner_username = fields.String()
    product_base_type = fields.Enum(CustomProductsValueType, by_value=True)
    is_shared = fields.Boolean()
    is_shared_internal = fields.Boolean()
    static_value = fields.List(fields.Dict())
    dynamic_value = fields.Dict(allow_none=True)


class CustomProductsGetListResponseSchema(Schema):
    class Meta:
        ordered = True

    id = fields.Integer()
    name = fields.String()
    updated_at = fields.DateTime()
    product_base_type = fields.Enum(CustomProductsValueType, by_value=True)
    is_mine = fields.Boolean()
    is_shared = fields.Boolean()
    is_shared_internal = fields.Boolean()
    owner_username = fields.String()


class CustomProductsListResponseSchema(Schema):
    class Meta:
        ordered = True

    result = fields.List(fields.Nested(CustomProductsGetListResponseSchema))
    can_create = fields.Boolean()
    created_count = fields.Integer()
    custom_products_limit = fields.Integer()


class CustomProductsErrorSchema(Schema):
    class Meta:
        ordered = True

    id = fields.Integer(required=True)
    error_message = fields.String(required=False)


class CustomProductsDeleteResponseSchema(Schema):
    class Meta:
        ordered = True

    deleted_ids = fields.List(fields.Integer())
    errors = fields.List(fields.Nested(CustomProductsErrorSchema))

class CustomProductsShareResponseSchema(Schema):
    class Meta:
        ordered = True

    shared_ids = fields.List(fields.Integer())
    errors = fields.List(fields.Nested(CustomProductsErrorSchema))

class CustomProductsListItemSchema(UserSavesItemSchema):
    """Card of a custom product on "My saves" page"""
    product_base_type = fields.String()

class CustomProductsListPageSchema(UserSavesPageSchema):
    """Page of custom products on "My saves" page"""
    result = fields.List(fields.Nested(CustomProductsListItemSchema))
