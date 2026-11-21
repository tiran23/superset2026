from datetime import datetime, timedelta
from typing import Any, Optional

from sqlalchemy import and_, func, not_, or_
from sqlalchemy.sql.elements import ColumnElement


FIELD_TEXT = "text"
FIELD_DATE = "dateTime"
FIELD_FLAG = "simplifiedFlag"
FIELD_ENUM = "enum"

TEXT_OPERATORS = (
    "=", "≠", "contains", "not contains", "start with", "end with", "is empty", "is not empty",
)
DATE_OPERATORS = ("=", "≠", ">", "<")
FLAG_OPERATORS = ("is true", "is false")
ENUM_OPERATORS = ("=", "≠")

MAX_DEPTH = 10

# param_name -> (SQL expression, field type) или для enum (SQL expression, FIELD_ENUM, {value из запроса: значение в базе})
FilterFields = dict[str, tuple]


class FilterParamsError(Exception):
    def __init__(self, message: str):
        self.message = message
        super().__init__(self.message)


def build_filter_condition(
    node: Optional[dict[str, Any]], fields: FilterFields
) -> Optional[ColumnElement]:
    """
    Convert filter_params tree (format of CriterialFilter from control module)
    into SQLAlchemy condition. Returns None for empty filter.

    Raises:
        FilterParamsError: unknown field, operator, node type or invalid value
    """
    if not node:
        return None
    return _build_node(node, fields, depth=0)


def _build_node(node: Any, fields: FilterFields, depth: int) -> Optional[ColumnElement]:
    if not isinstance(node, dict):
        raise FilterParamsError("Filter node must be an object")
    if depth > MAX_DEPTH:
        raise FilterParamsError(f"Filter nesting is deeper than {MAX_DEPTH}")

    node_type = node.get("type")
    if node_type == "group":
        return _build_group(node, fields, depth)
    if node_type == "condition":
        return _build_condition(node, fields)
    raise FilterParamsError(f"Unknown filter node type: {node_type}")


def _build_group(
    node: dict[str, Any], fields: FilterFields, depth: int
) -> Optional[ColumnElement]:
    relation = node.get("relation_in", "and")
    if relation not in ("and", "or"):
        raise FilterParamsError(f"Unknown relation_in: {relation}")

    children = node.get("children") or []
    if not isinstance(children, list):
        raise FilterParamsError("Group children must be a list")

    # пустые группы пропускаем: true внутри "или" снял бы весь фильтр
    conditions = [
        condition
        for condition in (_build_node(child, fields, depth + 1) for child in children)
        if condition is not None
    ]
    if not conditions:
        return None
    return and_(*conditions) if relation == "and" else or_(*conditions)


def _build_condition(node: dict[str, Any], fields: FilterFields) -> ColumnElement:
    param_name = node.get("param_name")
    if param_name not in fields:
        raise FilterParamsError(f"Unknown param_name: {param_name}")

    column, field_type, *options = fields[param_name]
    operator = node.get("condition_operator")
    value = node.get("value")

    if field_type == FIELD_TEXT:
        return _text_condition(column, operator, value)
    if field_type == FIELD_DATE:
        return _date_condition(column, operator, value)
    if field_type == FIELD_FLAG:
        return _flag_condition(column, operator)
    if field_type == FIELD_ENUM:
        return _enum_condition(column, operator, value, options[0])
    raise FilterParamsError(f"Unknown field type: {field_type}")


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _text_condition(column: ColumnElement, operator: Any, value: Any) -> ColumnElement:
    if operator not in TEXT_OPERATORS:
        raise FilterParamsError(f"Unknown operator for text field: {operator}")

    if operator == "is empty":
        return or_(column.is_(None), column == "")
    if operator == "is not empty":
        return and_(column.isnot(None), column != "")

    if not isinstance(value, str):
        raise FilterParamsError("Value for text field must be a string")

    escaped = _escape_like(value)
    if operator == "=":
        return func.lower(column) == func.lower(value)
    if operator == "≠":
        return or_(column.is_(None), func.lower(column) != func.lower(value))
    if operator == "contains":
        return column.ilike(f"%{escaped}%", escape="\\")
    if operator == "not contains":
        return or_(column.is_(None), not_(column.ilike(f"%{escaped}%", escape="\\")))
    if operator == "start with":
        return column.ilike(f"{escaped}%", escape="\\")
    # end with
    return column.ilike(f"%{escaped}", escape="\\")


def _parse_date_interval(value: Any) -> tuple[datetime, datetime]:
    """Date without time means the whole day, with time means the whole second."""
    if not isinstance(value, str):
        raise FilterParamsError("Value for date field must be a string")
    try:
        start = datetime.strptime(value, "%Y-%m-%d %H:%M:%S")
        return start, start + timedelta(seconds=1)
    except ValueError:
        pass
    try:
        start = datetime.strptime(value, "%Y-%m-%d")
        return start, start + timedelta(days=1)
    except ValueError as ex:
        raise FilterParamsError(
            f"Invalid date: {value}, expected YYYY-MM-DD or YYYY-MM-DD HH:mm:ss"
        ) from ex


def _date_condition(column: ColumnElement, operator: Any, value: Any) -> ColumnElement:
    if operator not in DATE_OPERATORS:
        raise FilterParamsError(f"Unknown operator for date field: {operator}")

    start, end = _parse_date_interval(value)
    if operator == "=":
        return and_(column >= start, column < end)
    if operator == "≠":
        return or_(column < start, column >= end)
    if operator == ">":
        return column >= end
    # <
    return column < start


def _flag_condition(column: ColumnElement, operator: Any) -> ColumnElement:
    if operator not in FLAG_OPERATORS:
        raise FilterParamsError(f"Unknown operator for flag field: {operator}")
    return column if operator == "is true" else not_(column)


def _enum_condition(
    column: ColumnElement, operator: Any, value: Any, allowed: dict[str, Any]
) -> ColumnElement:
    if operator not in ENUM_OPERATORS:
        raise FilterParamsError(f"Unknown operator for enum field: {operator}")
    if not isinstance(value, str) or value not in allowed:
        raise FilterParamsError(
            f"Unknown value: {value}, expected one of: {', '.join(allowed)}"
        )
    db_value = allowed[value]
    return column == db_value if operator == "=" else column != db_value
