from marshmallow import fields, Schema, validate

from superset.constants import IMPORT_STATUS_MAPPING

class BiFactResponseSchema(Schema):
    """Schema for BI Fact response"""
    id = fields.Integer()
    ext_code = fields.String()
    sdesc = fields.String()
    ldesc = fields.String()
    sdesc_ru = fields.String()
    ldesc_ru = fields.String()
    calc_rule = fields.String()
    calc_rule_ru = fields.String()
    calc_rule_ecode = fields.String()
    calc_rule_sql = fields.String()
    fact_type = fields.String()
    definition = fields.String()
    aggr_per = fields.String()
    aggr_prod = fields.String()
    aggr_mkt = fields.String()
    calc_rule_sql_parsed = fields.String()
    source_data_column = fields.String()
    show_estimation_mark = fields.Boolean()
    name_rating = fields.String()
    display_order_rating = fields.Integer()

    class Meta:
        ordered = True


class ParseResultSchema(Schema):
    """Schema for individual parse result"""
    id = fields.Integer()
    ext_code = fields.String()
    original_formula = fields.String()
    parsed_formula = fields.String()

    class Meta:
        ordered = True


class ParseErrorSchema(Schema):
    """Schema for parse error"""
    id = fields.Integer()
    ext_code = fields.String()
    original_formula = fields.String()
    error = fields.String()

    class Meta:
        ordered = True


class ParseAllResponseSchema(Schema):
    """Schema for parse all response"""
    total_processed = fields.Integer()
    successful_parses = fields.Integer()
    failed_parses = fields.Integer()
    results = fields.List(fields.Nested(ParseResultSchema))
    errors = fields.List(fields.Nested(ParseErrorSchema))

    class Meta:
        ordered = True


class ParseSingleResponseSchema(Schema):
    """Schema for parse single response"""
    id = fields.Integer()
    ext_code = fields.String()
    original_formula = fields.String()
    parsed_formula = fields.String()

    class Meta:
        ordered = True

class ImportErrorSchema(Schema):
    """Schema for import error"""
    fact_data = fields.Nested(BiFactResponseSchema)
    ext_code = fields.String()
    error = fields.String()

    class Meta:
        ordered = True

class ImportResponseSchema(Schema):
    """Schema for import response"""
    _status = fields.String(validate=validate.OneOf(list(IMPORT_STATUS_MAPPING.values())))
    updated = fields.Integer()
    created = fields.Integer()
    skipped = fields.Integer()
    errors = fields.Integer()
    total_imported = fields.Integer()
    updated_facts = fields.List(fields.Nested(BiFactResponseSchema))
    created_facts = fields.List(fields.Nested(BiFactResponseSchema))
    skipped_facts = fields.List(fields.Nested(BiFactResponseSchema))
    errors_facts = fields.List(fields.Nested(ImportErrorSchema))

    class Meta:
        ordered = True