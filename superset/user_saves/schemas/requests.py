from marshmallow import fields, Schema, EXCLUDE, validate

from superset.user_saves.constants import DEFAULT_ORDER_BY, COMMON_ORDER_BY


MAX_PAGE_SIZE = 500
DEFAULT_PAGE_SIZE = 50


class UserSavesListQuerySchema(Schema):
    """Query params of "My saves" list: search and pagination"""
    class Meta:
        unknown = EXCLUDE

    search_string = fields.String(required=False, missing="")
    page_number = fields.Integer(required=False, missing=0, validate=validate.Range(min=0))
    page_size = fields.Integer(
        required=False,
        missing=DEFAULT_PAGE_SIZE,
        validate=validate.Range(min=1, max=MAX_PAGE_SIZE),
    )


class UserSavesListBodySchema(Schema):
    """
    Body of "My saves" list: sorting and filter tree.
    Tabs override order_by with their own allowed keys.
    """
    class Meta:
        unknown = EXCLUDE

    order_by = fields.String(
        required=False,
        missing=DEFAULT_ORDER_BY,
        validate=validate.OneOf(COMMON_ORDER_BY),
    )
    filter_params = fields.Dict(required=False, allow_none=True, missing=None)
