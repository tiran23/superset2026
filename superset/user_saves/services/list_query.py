from typing import Any, Optional

from sqlalchemy import func, or_
from sqlalchemy.orm import Query
from sqlalchemy.sql.elements import ColumnElement
from sqlalchemy.sql.selectable import Subquery

from superset.user_saves.constants import UserSavesOrderBy


# order_by key -> [(column label, descending, compare case-insensitive)]
ORDER_BY_COLUMNS: dict[str, list[tuple[str, bool, bool]]] = {
    UserSavesOrderBy.NEWEST.value: [("updated_at", True, False)],
    UserSavesOrderBy.OLDEST.value: [("updated_at", False, False)],
    UserSavesOrderBy.NAME.value: [("name", False, True)],
    UserSavesOrderBy.DASHBOARD.value: [("dashboard_title", False, True)],
    UserSavesOrderBy.SLUG.value: [("dashboard_slug", False, True)],
    UserSavesOrderBy.VALUE_TYPE.value: [("value_type_order", False, False)],
    UserSavesOrderBy.ORDER.value: [("order_name", False, True)],
}


def search_condition(
    subquery: Subquery, labels: list[str], search_string: str
) -> Optional[ColumnElement]:
    """Substring in any of the columns, case-insensitive. None for empty search."""
    if not search_string:
        return None
    escaped = search_string.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    pattern = f"%{escaped}%"
    return or_(*(subquery.c[label].ilike(pattern, escape="\\") for label in labels))


def order_by_clauses(subquery: Subquery, order_by: str) -> list[ColumnElement]:
    """Sorting by key plus stable tail: updated_at desc, id desc."""
    clauses = []
    for label, descending, case_insensitive in ORDER_BY_COLUMNS[order_by]:
        column = subquery.c[label]
        if case_insensitive:
            column = func.lower(column)
        clauses.append(column.desc().nullslast() if descending else column.asc().nullslast())
    clauses.append(subquery.c.updated_at.desc())
    clauses.append(subquery.c.id.desc())
    return clauses


def fetch_page(
    query: Query, subquery: Subquery, order_by: str, page_number: int, page_size: int
) -> dict[str, Any]:
    """Count, own ids for select-all and rows of the page for filtered query."""
    count = query.count()
    selectable_ids = [
        row.id for row in query.filter(subquery.c.is_mine).with_entities(subquery.c.id)
    ]
    rows = (
        query.order_by(*order_by_clauses(subquery, order_by))
        .offset(page_number * page_size)
        .limit(page_size)
        .all()
    )
    return {"count": count, "selectable_ids": selectable_ids, "rows": rows}
