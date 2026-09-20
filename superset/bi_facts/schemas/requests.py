from marshmallow import fields, Schema, EXCLUDE, validate
from marshmallow.validate import Length

from superset.constants import FACT_TYPE_MAPPING


class BiFactPatchUpdateSchema(Schema):
    """Schema for updating a BI Fact"""
    class Meta:
        unknown = EXCLUDE
    
    ext_code = fields.String(validate=Length(min=1, max=50), allow_none=True, missing=None)
    sdesc = fields.String(validate=Length(min=1, max=255), allow_none=True, missing=None)
    ldesc = fields.String(allow_none=True, missing=None)
    sdesc_ru = fields.String(allow_none=True, missing=None)
    ldesc_ru = fields.String(allow_none=True, missing=None)
    calc_rule = fields.String(allow_none=True, missing=None)
    calc_rule_ru = fields.String(allow_none=True, missing=None)
    calc_rule_ecode = fields.String(allow_none=True, missing=None)
    calc_rule_sql = fields.String(allow_none=True, missing=None)
    fact_type = fields.String(
        allow_none=True, missing=None,
        validate=validate.OneOf(list(FACT_TYPE_MAPPING.values())),
        description="Fact type",
    )
    definition = fields.String(allow_none=True, missing=None)
    aggr_per = fields.String(allow_none=True, missing=None)
    aggr_prod = fields.String(allow_none=True, missing=None)
    aggr_mkt = fields.String(allow_none=True, missing=None)
    calc_rule_sql_parsed = fields.String(allow_none=True, missing=None)
    source_data_column = fields.String(allow_none=True, missing=None)
    show_estimation_mark = fields.Boolean(missing=False)
    name_rating = fields.String(allow_none=True, missing=None)
    display_order_rating = fields.Integer(allow_none=True, missing=None)

class BiFactCreateSchema(Schema):
    """Schema for creating a BI Fact"""
    ext_code = fields.String(required=True, validate=Length(min=1, max=50))
    calc_rule_sql = fields.String(required=True)
    fact_type = fields.String(
        required=True,
        validate=validate.OneOf(list(FACT_TYPE_MAPPING.values())),
        description="Fact type",
    )
    sdesc_ru = fields.String(required=True)
    sdesc = fields.String(allow_none=True, validate=Length(min=1, max=255), missing=None)
    ldesc = fields.String(allow_none=True, missing=None)
    ldesc_ru = fields.String(allow_none=True, missing=None)
    calc_rule = fields.String(allow_none=True, missing=None)
    calc_rule_ru = fields.String(allow_none=True, missing=None)
    calc_rule_ecode = fields.String(allow_none=True, missing=None)
    definition = fields.String(allow_none=True, missing=None)
    aggr_per = fields.String(allow_none=True, missing=None)
    aggr_prod = fields.String(allow_none=True, missing=None)
    aggr_mkt = fields.String(allow_none=True, missing=None)
    source_data_column = fields.String(allow_none=True, missing=None)
    show_estimation_mark = fields.Boolean(missing=False)
    name_rating = fields.String(allow_none=True, missing=None)
    display_order_rating = fields.Integer(allow_none=True, missing=None)


class GetByFilterSchema(Schema):
    """Schema for getting a BI Fact by filter"""
    key = fields.String(
        missing=None,
        validate=validate.OneOf([
            "ext_code", "sdesc", "ldesc", "sdesc_ru", "ldesc_ru",
            "calc_rule", "calc_rule_ru", "calc_rule_ecode", "calc_rule_sql",
            "fact_type", "definition", "aggr_per", "aggr_prod", "aggr_mkt",
            "calc_rule_sql_parsed", "id", "source_data_column", "show_estimation_mark"
        ]),
        description="Field to filter by",
        allow_none=True
    )
    is_extract_match = fields.Boolean(
        missing=False,
        description="Whether to match the extract value",
        allow_none=True
    )
    value = fields.String(
        missing=None,
        description="Value to match",
        allow_none=True
    )


class BiFactQuerySchema(Schema):
    """Schema for BI Facts query parameters"""

    order_by = fields.String(
        missing=None,
        validate=validate.OneOf([
            "ext_code", "sdesc", "ldesc", "sdesc_ru", "ldesc_ru",
            "calc_rule", "calc_rule_ru", "calc_rule_ecode", "calc_rule_sql",
            "fact_type", "definition", "aggr_per", "aggr_prod", "aggr_mkt",
            "calc_rule_sql_parsed", "id", "source_data_column", "show_estimation_mark"
        ]),
        description="Field to sort by",
        allow_none=True
    )
    order_direction = fields.String(
        missing=None,
        validate=validate.OneOf(["asc", "desc"]),
        description="Sort direction",
        allow_none=True
    )