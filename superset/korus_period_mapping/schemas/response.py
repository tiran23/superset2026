from marshmallow import Schema, fields, validate
from superset.constants import IMPORT_STATUS_MAPPING


class PeriodMapResponseSchema(Schema):
    """Схема для сериализации ответа с записью period_map"""
    
    id = fields.Integer(read_only=True)
    alias = fields.String(allow_none=True)
    period_variant = fields.String()
    period_value = fields.String()
    comparison_period_value = fields.String()
    use_alias = fields.Boolean()
    use_last_period_date = fields.Boolean()
    use_label = fields.Boolean()

    class Meta:
        ordered = True


class PeriodMapImportResponseSchema(Schema):
    """Schema for import response"""
    _status = fields.String(validate=validate.OneOf(list(IMPORT_STATUS_MAPPING.values())))
    updated = fields.Integer()
    created = fields.Integer()
    skipped = fields.Integer()
    total_imported = fields.Integer()
    updated_objects = fields.List(fields.Nested(PeriodMapResponseSchema))
    created_objects = fields.List(fields.Nested(PeriodMapResponseSchema))
    skipped_objects = fields.List(fields.Nested(PeriodMapResponseSchema))
    errors = fields.Boolean()
    error_message = fields.String()

    class Meta:
        ordered = True

    