from marshmallow import fields, Schema, EXCLUDE, validate
from superset.custom_products.constants import CustomProductsValueType
from superset.user_saves.constants import DEFAULT_ORDER_BY, CUSTOM_PRODUCTS_ORDER_BY
from superset.user_saves.schemas import UserSavesListBodySchema


class CustomProductsCreateSchema(Schema):
    class Meta:
        unknown = EXCLUDE

    name = fields.String(required=True)
    company_id = fields.Integer(required=True)
    order_id = fields.Integer(required=True)
    product_base_type = fields.Enum(CustomProductsValueType, by_value=True, required=True)
    static_value = fields.List(fields.String(), required=True)
    dynamic_value = fields.Dict(required=False, allow_none=True, missing=None)


class CustomProductsGetListQuerySchema(Schema):
    class Meta:
        unknown = EXCLUDE

    order_id = fields.Integer(required=True)
    company_id = fields.Integer(required=True)


class CustomProductsPatchUpdateSchema(Schema):
    class Meta:
        unknown = EXCLUDE

    name = fields.String(required=False)
    static_value = fields.List(fields.String(), required=False)


class CustomProductsDeleteSchema(Schema):
    class Meta:
        unknown = EXCLUDE

    ids = fields.List(fields.Integer(), required=True)

class CustomProductsShareAllSchema(Schema):
    class Meta:
        unknown = EXCLUDE

    ids = fields.List(fields.Integer(), required=True)
    is_shared = fields.Boolean(required=True)
class CustomProductsShareIntSchema(Schema):
    class Meta:
        unknown = EXCLUDE

    ids = fields.List(fields.Integer(), required=True)
    is_shared_internal = fields.Boolean(required=True)

class CustomProductsCopyTypeSchema(Schema):
    """Schema for copy request body"""
    copy_type = fields.String(required=False, missing="mine", validate=validate.OneOf(["mine", "shared"]))

    class Meta:
        ordered = True

class CustomProductsListBodySchema(UserSavesListBodySchema):
    """Body of "My saves" list for custom products"""
    order_by = fields.String(
        required=False,
        missing=DEFAULT_ORDER_BY,
        validate=validate.OneOf(CUSTOM_PRODUCTS_ORDER_BY),
    )
