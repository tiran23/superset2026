from marshmallow import Schema, fields
from marshmallow.fields import Boolean, Integer, String
from sqlglot.expressions import false


class CompanyResponseSchema(Schema):
    id = Integer()
    name = String()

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
    }
}

class OrderResponseSchema(Schema):
    id = Integer()
    name = String()
    on_hold = Boolean()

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

