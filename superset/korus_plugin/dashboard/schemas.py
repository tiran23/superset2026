from marshmallow import Schema, fields, validates, ValidationError
from superset.charts.schemas import (
    ChartDataClientDataShortRequestSchema,
    ChartDataKorusExportInfoOptionSchema,
    ChartDataKorusExportInfoSelectorSchema,
    ChartDataResultType,
    ChartDataResultFormat,
)
from typing import Any


class DashboardKorusExportInfoSchema(Schema):
    dashboard = fields.Nested(ChartDataKorusExportInfoOptionSchema)
    company = fields.Nested(ChartDataKorusExportInfoOptionSchema)
    order = fields.Nested(ChartDataKorusExportInfoOptionSchema)
    selected_selectors = fields.Nested(ChartDataKorusExportInfoSelectorSchema)


class DashboardClientDataPayloadItemSchema(ChartDataClientDataShortRequestSchema):
    """
    Элемент payload дашбордного экспорта.

    `json` НЕ валидируем построчно: эндпоинт берёт данные из сырого тела запроса и
    отдаёт их пандасу как есть. Строгая `List(Nested(ChartDataResponseResult))` по
    каждой строке только рубит валидный payload (→ 400) и тормозит на больших данных.
    """
    json = fields.Raw(required=False, allow_none=True)


class DashboardClientDataRequestSchema(Schema):
    """Схема для метода dashboard/client_data"""
    result_type = fields.Enum(ChartDataResultType, by_value=True)
    result_format = fields.Enum(ChartDataResultFormat, by_value=True)
    korus_export_info = fields.Nested(DashboardKorusExportInfoSchema)
    payload = fields.List(
        fields.Nested(DashboardClientDataPayloadItemSchema),
        metadata={"description": "A list of results for each corresponding query in the request."},
        required=True,
    )

    @validates("payload")
    def validate_payload_not_empty(self, value: list[dict[str, Any]]):
        if not value:
            raise ValidationError('List must contain at least one item.')

