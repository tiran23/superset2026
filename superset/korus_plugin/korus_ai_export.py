from __future__ import annotations

"""Сборка компактного JSON для AI-разбора дашборда.

Принимает тот же payload, что и dashboard/client_data (Excel-экспорт),
и собирает из него урезанный JSON для отправки во внешний AI-workflow:
без id, SQL, rls_restrictions и form_data — только данные и подписи.
"""

import math
from typing import Any

from superset.constants import (
    EXCEL_EXPORT_DEFAULT_REMOVE,
    EXCEL_EXPORT_DEFAULT_REPLACE,
    EXCEL_EXPORT_DEFAULT_REPLACE_WITH,
)


def clean_string(value: str) -> str:
    """Чистит служебные разделители: 'MDLZ CHOCOLATE|<--|P000...' -> 'MDLZ CHOCOLATE'."""
    remove_pos = value.find(EXCEL_EXPORT_DEFAULT_REMOVE)
    if remove_pos != -1:
        value = value[:remove_pos]
    return value.replace(EXCEL_EXPORT_DEFAULT_REPLACE, EXCEL_EXPORT_DEFAULT_REPLACE_WITH)


def clean_value(value: Any, augment: dict[str, str] | None = None) -> Any:
    """Чистит строки и приводит значения к валидному JSON (NaN/Inf -> None).

    Если значение несёт id-хвост '|<--|<tag>' и tag есть в augment-карте
    (одноимённая сущность из селекторов), вместо чистки подставляется
    дополненное имя из селектора — байт-в-байт та же форма (LLD-003).
    """
    if isinstance(value, str):
        if augment:
            remove_pos = value.find(EXCEL_EXPORT_DEFAULT_REMOVE)
            if remove_pos != -1:
                tag = value[remove_pos + len(EXCEL_EXPORT_DEFAULT_REMOVE):]
                if tag in augment:
                    return augment[tag]
        return clean_string(value)
    if isinstance(value, float) and not math.isfinite(value):
        return None
    return value


def clean_row(
    row: dict[str, Any], augment: dict[str, str] | None = None
) -> dict[str, Any]:
    return {
        clean_string(key): clean_value(value, augment)
        for key, value in row.items()
    }


# буква гранулярности в per_tag, как в KorusUtils._parse_period_timestamp
PERIOD_GRANULARITY = {"W": "week", "M": "month", "R": "month"}


def format_period_tag(tag: str) -> str:
    """'W 2024 38' -> 'week 38 of 2024', 'R 2024 05' -> 'month 05 of 2024'.

    Незнакомый формат возвращается как есть — модель увидит сырой тег,
    это лучше молчаливой потери.
    """
    parts = tag.split()
    if len(parts) == 3 and parts[0] in PERIOD_GRANULARITY:
        return f"{PERIOD_GRANULARITY[parts[0]]} {parts[2]} of {parts[1]}"
    return tag


def collapse_period(tags: list[str]) -> dict[str, str] | None:
    """Список периодов ['W 2024 38', ..., 'W 2025 37'] -> {'from': ..., 'to': ...}.

    Схлопывание безопасно: списки периодов строятся селектором только как
    непрерывные диапазоны (rolling last-N / YTD / custom min:max),
    см. KorusUtils.get_period_tags_*.
    """
    if not tags:
        return None
    return {"from": format_period_tag(tags[0]), "to": format_period_tag(tags[-1])}


# списки селекторов -> группа иерархии: products и products_100 описывают
# одни и те же сущности продуктового справочника (аналогично рынки)
SELECTOR_GROUPS = {
    "products": "products",
    "products_100": "products",
    "markets": "markets",
    "markets_100": "markets",
}


def _selector_items(
    selected_selectors: dict[str, Any],
) -> dict[str, list[tuple[str | None, str]]]:
    """Сырые селекторы payload'а -> {'products': [(tag, label), ...], ...}."""
    out: dict[str, list[tuple[str | None, str]]] = {}
    for selector_name, selector in (selected_selectors or {}).items():
        items = (selector or {}).get("items") or []
        out[selector_name] = [
            (item.get("key"), clean_string(item["label"])) for item in items
        ]
    return out


def _build_augment_map(
    items_by_list: dict[str, list[tuple[str | None, str]]],
) -> dict[str, str]:
    """tag -> дополненное имя 'Label (Id: <tag>)' для одноимённых сущностей.

    Коллизия — одно имя у разных tag внутри группы (products∪products_100,
    markets∪markets_100): значения из разных списков встречаются в одних
    и тех же строках chart_data, поэтому дедуп считается по объединению.
    Дополняются ВСЕ коллидирующие имена; уникальные не трогаются (LLD-003).
    """
    names_by_group: dict[str, dict[str, set[str]]] = {}
    for list_name, items in items_by_list.items():
        group = SELECTOR_GROUPS.get(list_name, list_name)
        for tag, label in items:
            if tag:
                names_by_group.setdefault(group, {}).setdefault(label, set()).add(tag)

    augment: dict[str, str] = {}
    for names in names_by_group.values():
        for label, tags in names.items():
            if len(tags) > 1:
                for tag in tags:
                    augment[tag] = f"{label} (Id: {tag})"
    return augment


def _nearest_selected_ancestor(
    tag: str,
    selected: set[str],
    parents: dict[str, set[str]],
    max_depth: int = 64,
) -> str | None:
    """Ближайший предок tag из множества selected, BFS вверх по parent-карте.

    Невыбранные промежуточные уровни пропускаются (A⊃B⊃C, выбраны A и C ->
    предок C это A). Несколько родителей (продукт в нескольких иерархиях)
    обходятся все; max_depth страхует от циклов в данных.
    """
    frontier = sorted(parents.get(tag, ()))
    seen = {tag}
    for _ in range(max_depth):
        if not frontier:
            return None
        next_frontier: list[str] = []
        for parent in frontier:
            if parent in seen:
                continue
            seen.add(parent)
            if parent in selected:
                return parent
            next_frontier.extend(sorted(parents.get(parent, ())))
        frontier = next_frontier
    return None


def build_selector_objects(
    selected_selectors: dict[str, Any],
    parent_maps: dict[str, dict[str, set[str]]] | None = None,
) -> tuple[dict[str, list[dict[str, str]]], dict[str, str]]:
    """Селекторы в формате LLD-003: списки объектов {name, part_of?}.

    part_of — имя ближайшего предка ИЗ ЭТОГО ЖЕ СПИСКА; без иерархии
    (parent_maps пуст) все объекты уходят без part_of, формат валиден.
    Возвращает также augment-карту (tag -> дополненное имя) — она нужна
    chart_data, чтобы значения измерений совпадали с селекторами байт-в-байт.
    """
    items_by_list = _selector_items(selected_selectors)
    augment = _build_augment_map(items_by_list)
    parent_maps = parent_maps or {}

    selectors: dict[str, list[dict[str, str]]] = {}
    for list_name, items in items_by_list.items():
        group = SELECTOR_GROUPS.get(list_name, list_name)
        parents = parent_maps.get(group) or {}
        label_by_tag = {tag: label for tag, label in items if tag}
        selected_tags = set(label_by_tag)

        objects: list[dict[str, str]] = []
        for tag, label in items:
            obj = {"name": augment.get(tag, label) if tag else label}
            if tag and parents:
                ancestor = _nearest_selected_ancestor(
                    tag, selected_tags - {tag}, parents
                )
                if ancestor:
                    obj["part_of"] = augment.get(
                        ancestor, label_by_tag[ancestor]
                    )
            objects.append(obj)
        selectors[list_name] = objects
    return selectors, augment


def extract_title(export_info: dict[str, Any], key: str) -> str | None:
    return ((export_info or {}).get(key) or {}).get("title")


def build_chart_export(
    payload: dict[str, Any],
    export_info: dict[str, Any],
    augment: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Собирает данные одного чарта: подписи, периоды, очищенные строки данных."""
    chart: dict[str, Any] = {}

    chart_title = extract_title(export_info, "chart")
    if chart_title:
        chart["chart_name"] = chart_title

    results = payload.get("json") or []
    data_rows: list[dict[str, Any]] = []
    for result in results:
        selected_period = result.get("selected_period") or {}
        analysed = collapse_period(selected_period.get("period") or [])
        comparison = collapse_period(selected_period.get("comparison_period") or [])
        comparison_prev = collapse_period(
            selected_period.get("comparison_period_prev") or []
        )
        if analysed and "analysed_period" not in chart:
            chart["analysed_period"] = analysed
        if comparison and "period_for_comparison" not in chart:
            chart["period_for_comparison"] = comparison
        if comparison_prev and "period_for_comparison_prev" not in chart:
            chart["period_for_comparison_prev"] = comparison_prev

        data_rows.extend(
            clean_row(row, augment) for row in result.get("data") or []
        )

    chart["chart_data"] = data_rows
    return chart


def build_dashboard_ai_export(
    json_body: dict[str, Any],
    parent_maps: dict[str, dict[str, set[str]]] | None = None,
) -> dict[str, Any]:
    """Собирает итоговый JSON для AI-разбора из тела запроса dashboard/client_data.

    Формат согласован с командой AI-workflow (dataDashboard_tobe_v4 / LLD-003):
    dashboard_settings + dashboard_charts[], периоды и данные — per-chart,
    селекторы — объекты {name, part_of?} с дедупом одноимённых через
    ' (Id: <тег>)'. parent_maps — иерархия из korus_ai_hierarchy.load_parent_maps;
    без неё селекторы уходят без part_of.
    Идентификация юзера сюда не входит — её добавляет ручка отдельным
    полем конверта, см. KorusDashboardRestApi.ai_analysis.
    """
    export_info = json_body.get("korus_export_info") or {}
    payloads = json_body.get("payload") or []

    settings: dict[str, Any] = {}
    dashboard_title = extract_title(export_info, "dashboard")
    if dashboard_title:
        settings["dashboard"] = dashboard_title
    company_title = extract_title(export_info, "company")
    if company_title:
        settings["company"] = company_title
    order_title = extract_title(export_info, "order")
    if order_title:
        settings["order"] = order_title
    settings["selected_selectors"], augment = build_selector_objects(
        export_info.get("selected_selectors"), parent_maps
    )

    charts = []
    for payload in payloads:
        # per-payload korus_export_info уточняет общий (как в client_data)
        merged_info = {**export_info, **(payload.get("korus_export_info") or {})}
        charts.append(build_chart_export(payload, merged_info, augment))

    return {
        "dashboard_settings": settings,
        "dashboard_charts": charts,
    }
