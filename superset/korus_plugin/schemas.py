import re
from typing import Any

from marshmallow import Schema, ValidationError, fields, pre_load, validate
from marshmallow.fields import Boolean, Integer, String
from sqlglot.expressions import false


class CompanyResponseSchema(Schema):
    id = Integer()
    name = String()
    is_favorite = Boolean()

class UserCompaniesResponseSchema(Schema):
    user_id = Integer()
    companies = fields.List(fields.Nested(CompanyResponseSchema))

order_by_company_user_param_schema = {
    "type": "object",
    "properties":{
        "company_id": {"type": "integer", "description": "ID компании выбранной ранее"},
        "dashboard_id": {"type": "integer", "description": "ID дашборда для фильтрации ордеров"},
        "s": {"type": "string", "default": "",
              "description": "Поиск по подстроке в названии компании",},
        "favorites_only": {"type": "boolean", "default": False,
                           "description": "Показывать только избранные ордера"},
    }
}

class OrderResponseSchema(Schema):
    id = Integer()
    name = String()
    on_hold = Boolean()
    is_favorite = Boolean()

class OrdersByCompanyUserResponseSchema(Schema):
    user_id = Integer()
    company_id = Integer()
    orders = fields.List(fields.Nested(OrderResponseSchema))


class TagInTreeSchema(Schema):
    """Тег дашборда"""
    id = Integer()
    name = String()
    type = String()


class DashboardInTreeSchema(Schema):
    """Дашборд внутри главы"""
    id = Integer()
    dashboard_title = String()
    slug = String(allow_none=True)
    url = String()
    thumbnail_url = String(allow_none=True)
    dashboard_description = String(allow_none=True)
    dashboard_image_url = String(allow_none=True)
    changed_on_delta_humanized = String(allow_none=True)
    published = Boolean()
    display_order = Integer()
    tags = fields.List(fields.Nested(TagInTreeSchema))


class ChapterInTreeSchema(Schema):
    """Глава с дашбордами"""
    id = Integer()
    name = String()
    display_order = Integer()
    dashboards = fields.List(fields.Nested(DashboardInTreeSchema))


class BookTreeSchema(Schema):
    """Книга с главами и дашбордами"""
    id = Integer()
    name = String()
    display_order = Integer()
    chapters = fields.List(fields.Nested(ChapterInTreeSchema))


class BooksTreeResponseSchema(Schema):
    """Полное дерево книг"""
    books = fields.List(fields.Nested(BookTreeSchema))


_HEX_COLOR_PATTERN = re.compile(r"^#[0-9A-Fa-f]{6}$")
MAX_PG_INT4 = 2_147_483_647


def _validate_hex_color(value: str) -> None:
    if not _HEX_COLOR_PATTERN.match(value):
        raise ValidationError("Color must match #RRGGBB format.")


class CompanyPaletteUpsertSchema(Schema):
    """Request schema for creating or updating the current user's company palette."""

    colors = fields.List(
        fields.String(validate=_validate_hex_color),
        required=True,
        validate=validate.Length(min=1, max=20),
    )
    is_shared = fields.Boolean(load_default=False)
    name = fields.String(
        allow_none=True,
        load_default=None,
        validate=validate.Length(max=120),
    )
    activate = fields.Boolean(load_default=True)

    @pre_load
    def _normalize_fields(self, data: Any, **_kwargs: Any) -> Any:
        if not isinstance(data, dict):
            return data
        normalized = dict(data)
        raw_colors = normalized.get("colors")
        if isinstance(raw_colors, list):
            normalized["colors"] = [
                item.strip().upper() if isinstance(item, str) else item
                for item in raw_colors
            ]
        raw_name = normalized.get("name")
        if isinstance(raw_name, str):
            stripped_name = raw_name.strip()
            normalized["name"] = stripped_name if stripped_name else None
        return normalized


class CompanyPaletteActiveSchema(Schema):
    """Request schema for selecting or clearing the active company palette."""

    palette_id = fields.Integer(
        allow_none=True,
        required=True,
        validate=validate.Range(min=1, max=MAX_PG_INT4),
    )

    @pre_load
    def _reject_bool_palette_id(self, data: Any, **_kwargs: Any) -> Any:
        if isinstance(data, dict) and isinstance(data.get("palette_id"), bool):
            raise ValidationError({"palette_id": ["Not a valid integer."]})
        return data
