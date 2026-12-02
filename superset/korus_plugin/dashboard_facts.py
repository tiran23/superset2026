# Licensed to the Apache Software Foundation (ASF) under one
# or more contributor license agreements.  See the NOTICE file
# distributed with this work for additional information
# regarding copyright ownership.  The ASF licenses this file
# to you under the Apache License, Version 2.0 (the
# "License"); you may not use this file except in compliance
# with the License.  You may obtain a copy of the License at
#
#   http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing,
# software distributed under the License is distributed on an
# "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
# KIND, either express or implied.  See the License for the
# specific language governing permissions and limitations
# under the License.
from __future__ import annotations

import json
import re
from collections.abc import Iterable
from typing import Any, NamedTuple

BI_FACT_IDENTIFIER_PATTERN = re.compile(r"[A-Za-z_][A-Za-z0-9_%]*")
BI_FACT_CODE_PATTERN = re.compile(r"\A[A-Za-z_][A-Za-z0-9_%]*\Z")
BI_FACT_AGGREGATE_PATTERN = re.compile(
    r"\A(SUM|AVG|MIN|COUNT|MAX|COUNT_DISTINCT|LM)\s*\(\s*([A-Za-z_][A-Za-z0-9_%]*)\s*\)\Z",
    re.IGNORECASE,
)
EXTRACT_KEYS_PATTERN = re.compile(r"[A-Z][A-Z0-9_]*")

KNOWN_SUFFIXES = (
    "_TP",
    "_TM",
    "_COMP",
    "_TP_TM",
    "_TM_TP",
    "_TTM",
    "_TP_COMP",
    "_TM_COMP",
    "_COMP_TP",
    "_COMP_TM",
    "V_CHG",
)

BLACKLIST_SUFFIXES = (
    "V",
    "E",
    "U",
    "E2",
    "E3",
    "E4",
    "E5",
    "PU",
)
BLACKLIST_SUFFIXES_SET = frozenset(BLACKLIST_SUFFIXES)
BASES_BY_LENGTH_DESC = tuple(sorted(BLACKLIST_SUFFIXES, key=len, reverse=True))

BLACKLIST_EXCEPTIONS = frozenset(
    {
        "V_CUR",
        "E_CUR",
        "U_CUR",
        "E2_CUR",
        "PU_CUR",
    }
)

METRIC_FIELDS = (
    "metric",
    "size",
    "x",
    "y",
    "dotted_x_axis",
    "dotted_y_axis",
)

METRIC_ARRAY_FIELDS = (
    "metrics",
    "metrics_b",
    "metricsB",
)

COLUMN_ARRAY_FIELDS = (
    "columns",
    "groupby",
    "groupby_b",
    "groupbyB",
    "all_columns",
    "entity",
    "series",
)

BASE_FACT_TYPE = "Базовый"
# 100% market, 100% product, comparison period, combined too: not listed by the search
SEARCH_EXCLUDED_SUFFIX_PATTERN = re.compile(r"_(TM|TP|COMP)\Z", re.IGNORECASE)
NUMBER_RUN_PATTERN = re.compile(r"(\d+)")
# ASCII punctuation in the primary order of the ICU root collation
ICU_PUNCTUATION_ORDER = " _-,;:!?.'\"()[]{}@*/\\&#%`^+<=>|~$"
CYRILLIC_ORDER = "абвгдежзийклмнопрстуфхцчшщъыьэюя"


class _FactsCatalog(NamedTuple):
    known_codes: set[str]
    facts_by_code: dict[str, dict]
    graph: dict[str, set[str]]
    base_keys_by_column: dict[str, tuple[str, ...]]


def _resolve_known_code(raw_token: str, known_codes: set[str]) -> str | None:
    current = raw_token
    for _ in range(10):
        if current in known_codes:
            return current
        upper = current.upper()
        matched_suffix = next(
            (suffix for suffix in KNOWN_SUFFIXES if upper.endswith(suffix)),
            None,
        )
        if not matched_suffix:
            return None
        current = current[: -len(matched_suffix)]
    return None


def _normalize_dashboard_bi_fact_code(
    bi_fact_code: str,
    known_codes: set[str],
) -> list[str]:
    if not isinstance(bi_fact_code, str):
        return []
    trimmed = bi_fact_code.strip()

    aggregate_match = BI_FACT_AGGREGATE_PATTERN.match(trimmed)
    if aggregate_match:
        inner = aggregate_match.group(2)
        resolved = _resolve_known_code(inner, known_codes)
        return [resolved if resolved is not None else inner]

    if BI_FACT_CODE_PATTERN.match(trimmed):
        resolved = _resolve_known_code(trimmed, known_codes)
        return [resolved if resolved is not None else trimmed]

    return []


def _extract_keys(expr: str) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for match in EXTRACT_KEYS_PATTERN.findall(expr):
        if match not in seen:
            seen.add(match)
            result.append(match)
    return result


def _build_facts_catalog(facts: list[dict]) -> _FactsCatalog:
    known_codes: set[str] = set()
    facts_by_code: dict[str, dict] = {}
    fact_by_column: dict[str, dict] = {}

    for item in facts:
        if not isinstance(item, dict):
            continue
        ext_code = item.get("ext_code")
        if isinstance(ext_code, str) and ext_code:
            known_codes.add(ext_code)
            if ext_code not in facts_by_code:
                facts_by_code[ext_code] = item
            if ext_code not in fact_by_column:
                fact_by_column[ext_code] = item
        sdesc_ru = item.get("sdesc_ru")
        if isinstance(sdesc_ru, str) and sdesc_ru not in fact_by_column:
            fact_by_column[sdesc_ru] = item

    graph: dict[str, set[str]] = {}
    base_keys_by_fact_id: dict[int, tuple[str, ...]] = {}

    for item in facts:
        if not isinstance(item, dict):
            continue
        parsed = item.get("calc_rule_sql_parsed") or ""
        if isinstance(parsed, str) and parsed:
            base_keys_by_fact_id[id(item)] = tuple(
                key.split("_CUR")[0].split("_COMP")[0]
                for key in _extract_keys(parsed)
            )

        ext_code = item.get("ext_code")
        if not isinstance(ext_code, str):
            continue

        ecode = item.get("calc_rule_ecode") or ""
        deps: set[str] = set()
        for formula in (ecode, parsed):
            if not isinstance(formula, str) or not formula:
                continue
            for token in BI_FACT_IDENTIFIER_PATTERN.findall(formula):
                normalized = _resolve_known_code(token, known_codes)
                if normalized and normalized != ext_code:
                    deps.add(normalized)

        graph[ext_code] = deps

    base_keys_by_column: dict[str, tuple[str, ...]] = {
        col: base_keys_by_fact_id.get(id(matched), ())
        for col, matched in fact_by_column.items()
    }

    return _FactsCatalog(
        known_codes=known_codes,
        facts_by_code=facts_by_code,
        graph=graph,
        base_keys_by_column=base_keys_by_column,
    )


def _canonicalize_bi_fact_code(code: str) -> str:
    upper = code.upper()
    for base in BASES_BY_LENGTH_DESC:
        legacy_prefix = f"{base}CUR"
        if upper.startswith(legacy_prefix):
            return f"{base}_CUR{upper[len(legacy_prefix):]}"
    return upper


def _is_blacklisted_bi_fact_code(code: str) -> bool:
    canonicalized_code = _canonicalize_bi_fact_code(code)
    if canonicalized_code in BLACKLIST_EXCEPTIONS:
        return False
    if canonicalized_code in BLACKLIST_SUFFIXES_SET:
        return True

    current_code = canonicalized_code
    for _ in range(10):
        matched_suffix = next(
            (suffix for suffix in KNOWN_SUFFIXES if current_code.endswith(suffix)),
            None,
        )
        if not matched_suffix:
            return False
        current_code = current_code[: -len(matched_suffix)]
        if (
            current_code in BLACKLIST_EXCEPTIONS
            or current_code in BLACKLIST_SUFFIXES_SET
        ):
            return True

    return False


def _resolve_bi_facts_with_catalog(
    codes: Iterable[str],
    catalog: _FactsCatalog,
) -> set[str]:
    result_codes: set[str] = set()
    queue: list[str] = []
    known_codes = catalog.known_codes
    graph = catalog.graph

    for raw_code in codes:
        for normalized_code in _normalize_dashboard_bi_fact_code(
            raw_code, known_codes
        ):
            result_codes.add(normalized_code)
            if normalized_code in known_codes:
                queue.append(normalized_code)

    index = 0
    while index < len(queue):
        current_code = queue[index]
        index += 1

        dependencies = graph.get(current_code)
        if not dependencies:
            continue

        for dep_code in dependencies:
            if dep_code not in result_codes:
                result_codes.add(dep_code)
                queue.append(dep_code)

    return {
        code for code in result_codes if not _is_blacklisted_bi_fact_code(code)
    }


def _add_code(codes: set[str], value: Any) -> None:
    if isinstance(value, str) and value.strip():
        codes.add(value)


def _add_metric(metric: Any, codes: set[str]) -> None:
    if isinstance(metric, str):
        _add_code(codes, metric)
        return
    if not isinstance(metric, dict):
        return
    for field in ("label", "metric_name", "optionName"):
        _add_code(codes, metric.get(field))
    column = metric.get("column")
    if isinstance(column, dict):
        _add_code(codes, column.get("column_name"))


def _add_column(column: Any, codes: set[str]) -> None:
    if isinstance(column, str):
        _add_code(codes, column)
        return
    if not isinstance(column, dict):
        return
    _add_code(codes, column.get("label"))
    _add_code(codes, column.get("column_name"))


def _chart_fact_codes(form_data: Any) -> set[str]:
    codes: set[str] = set()
    if not isinstance(form_data, dict):
        return codes

    for field in METRIC_FIELDS:
        _add_metric(form_data.get(field), codes)

    for field in METRIC_ARRAY_FIELDS:
        metrics = form_data.get(field)
        if isinstance(metrics, list):
            for metric in metrics:
                _add_metric(metric, codes)

    for field in COLUMN_ARRAY_FIELDS:
        columns = form_data.get(field)
        if isinstance(columns, list):
            for column in columns:
                _add_column(column, codes)

    return codes


def _extract_swap_columns(value: Any) -> list[str]:
    if not isinstance(value, dict):
        return []
    swap_cols = value.get("swapCols")
    if isinstance(swap_cols, list):
        return [
            col["columnName"]
            for col in swap_cols
            if isinstance(col, dict) and isinstance(col.get("columnName"), str)
        ]
    col_name = value.get("columnName")
    if isinstance(col_name, str):
        return [col_name]
    return []


def _swap_base_facts_with_catalog(
    value: dict,
    catalog: _FactsCatalog,
) -> list[str]:
    cols = _extract_swap_columns(value)
    seen: set[str] = set()
    base_facts: list[str] = []
    base_keys_by_column = catalog.base_keys_by_column
    for col in cols:
        for base in base_keys_by_column.get(col, ()):
            if base not in seen:
                seen.add(base)
                base_facts.append(base)
    return base_facts


def _facts_chart_swaps(json_metadata: Any) -> list[dict]:
    meta: Any = None
    if isinstance(json_metadata, dict):
        meta = json_metadata
    elif isinstance(json_metadata, str) and json_metadata:
        try:
            meta = json.loads(json_metadata)
        except (ValueError, TypeError):
            meta = None

    if not isinstance(meta, dict):
        return []

    selector_config = meta.get("selector_configuration")
    if not isinstance(selector_config, list):
        return []

    facts_selector = next(
        (
            selector
            for selector in selector_config
            if isinstance(selector, dict)
            and selector.get("type_selector") == "Facts"
        ),
        None,
    )
    if not facts_selector:
        return []

    chart_swaps = facts_selector.get("chartSwaps")
    if not isinstance(chart_swaps, list):
        return []
    return [chart_swap for chart_swap in chart_swaps if isinstance(chart_swap, dict)]


def _swaps_of(chart_swap: dict) -> list[dict]:
    swaps = chart_swap.get("swaps")
    if not isinstance(swaps, list):
        return []
    return [swap for swap in swaps if isinstance(swap, dict)]


def _swap_values(swap: dict) -> list[dict]:
    values = [swap.get("defaultValue")]
    swap_values = swap.get("swapValues")
    if isinstance(swap_values, list):
        values.extend(swap_values)
    return [value for value in values if isinstance(value, dict)]


def _normalize_value_id(value_id: Any) -> Any:
    if isinstance(value_id, bool):
        return None
    if isinstance(value_id, int):
        return value_id
    if isinstance(value_id, str) and value_id:
        return value_id
    return None


def _value_id(value: dict) -> Any:
    return _normalize_value_id(value.get("id"))


def _available_swap_ids(
    chart_swaps: list[dict],
    catalog: _FactsCatalog,
    available_base_facts: set[str],
) -> set:
    # getAvailableSwapsData: an id is available when the order has all base facts
    # of its value
    ids: set = set()
    for chart_swap in chart_swaps:
        for swap in _swaps_of(chart_swap):
            for value in _swap_values(swap):
                base_facts = _swap_base_facts_with_catalog(value, catalog)
                if all(bf in available_base_facts for bf in base_facts):
                    ids.add(_value_id(value))
    ids.discard(None)
    return ids


def _selectable_values(swap: dict, available_ids: set) -> list[dict]:
    candidates = _swap_values(swap)
    if swap.get("canCustomize"):
        raw_custom_ids = swap.get("customizedSwapIds")
        if isinstance(raw_custom_ids, list) and raw_custom_ids:
            allowed_ids = {_normalize_value_id(cid) for cid in raw_custom_ids}
            allowed_ids.discard(None)
        else:
            default_id = (
                _value_id(swap["defaultValue"])
                if isinstance(swap.get("defaultValue"), dict)
                else None
            )
            allowed_ids = {default_id} if default_id is not None else set()
        candidates = [v for v in candidates if _value_id(v) in allowed_ids]

    values = [value for value in candidates if _value_id(value) in available_ids]
    if values:
        return values
    # with nothing available the dashboard still falls back to the default value
    default = swap.get("defaultValue")
    if isinstance(default, dict) and _value_id(default) is not None:
        return [default]
    return []


def _js_truthy(value: Any) -> bool:
    return isinstance(value, (list, dict)) or bool(value)


def _value_columns(value: dict) -> list[str]:
    if "columnName" in value:
        columns = [value.get("columnName")]
    else:
        swap_cols = value.get("swapCols")
        columns = [
            col.get("columnName")
            for col in (swap_cols if isinstance(swap_cols, list) else [])
            if isinstance(col, dict)
        ]
    return [col for col in columns if isinstance(col, str)]


def _default_columns(swap: dict) -> list[str]:
    default = swap.get("defaultValue")
    if not isinstance(default, dict):
        return []
    if swap.get("group"):
        swap_cols = default.get("swapCols")
        columns = [
            col.get("columnName")
            for col in (swap_cols if isinstance(swap_cols, list) else [])
            if isinstance(col, dict)
        ]
    else:
        columns = [default.get("columnName")]
    return [col for col in columns if isinstance(col, str)]


def _replace_text_in_parentheses(text: Any, replacement: str) -> str:
    if not isinstance(text, str) or not text:
        return replacement
    open_idx = text.find("(")
    close_idx = text.find(")")
    if open_idx != -1 and close_idx != -1 and open_idx < close_idx:
        return text[: open_idx + 1] + replacement + text[close_idx:]
    return replacement


def _swapped_column_object(template: dict, column_name: str, key: str) -> dict:
    column = template.get("column")
    return {
        **template,
        "label": _replace_text_in_parentheses(template.get("label"), column_name),
        "optionName": f"{key}_{column_name}",
        "column": {
            **(column if isinstance(column, dict) else {}),
            "column_name": column_name,
        },
    }


def _apply_swaps(
    form_data: dict,
    swaps: list[dict],
    selected: list[dict],
    init_form_data: Any,
    key: str,
) -> dict:
    """applySwapHandler (applyFactSwaps.ts): form data with these values selected."""
    if not selected or not _js_truthy(form_data.get(key)):
        return form_data

    next_form_data = dict(form_data)
    current = form_data[key]
    columns = [col for value in selected for col in _value_columns(value)]

    if isinstance(current, list):
        replaced = {col for swap in swaps for col in _default_columns(swap)}
        init = init_form_data.get(key) if isinstance(init_form_data, dict) else None
        base = init if _js_truthy(init) else current
        if not isinstance(base, list):
            return next_form_data
        if all(isinstance(item, str) for item in current):
            next_form_data[key] = [
                item
                for item in base
                if not (isinstance(item, str) and item in replaced)
            ] + columns
        elif isinstance(current[0], dict):
            next_form_data[key] = [
                item
                for item in base
                if not (
                    isinstance(item, dict)
                    and isinstance(item.get("column"), dict)
                    and item["column"].get("column_name") in replaced
                )
            ] + [_swapped_column_object(current[0], col, key) for col in columns]
        return next_form_data

    if len(swaps) == 1 and not swaps[0].get("group"):
        column_name = selected[0].get("columnName")
        if isinstance(current, str):
            next_form_data[key] = column_name
        elif (
            isinstance(current, dict)
            and _js_truthy(current.get("column"))
            and isinstance(column_name, str)
        ):
            next_form_data[key] = _swapped_column_object(current, column_name, key)
    return next_form_data


def _slice_id_number(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return value
    if isinstance(value, str):
        try:
            return float(value)
        except ValueError:
            return None
    return None


def _chart_swap_for(
    form_data: dict,
    chart_swaps: list[dict],
    chart_uuids: dict,
) -> dict | None:
    # resolveFactSwapsForOrder finds the chart by uuid, then factsApplier takes
    # the first match by slice id
    slice_id = form_data.get("slice_id")
    if not isinstance(slice_id, int) or isinstance(slice_id, bool):
        return None
    for chart_swap in chart_swaps:
        uuid = chart_swap.get("uuid")
        swap_slice_id = (
            chart_uuids.get(uuid) if isinstance(uuid, str) else None
        ) or chart_swap.get("sliceId")
        if _slice_id_number(swap_slice_id) == slice_id:
            return chart_swap
    return None


def _chart_codes_with_swaps(
    form_data: dict,
    chart_swap: dict,
    available_ids: set,
) -> set[str]:
    """Codes the facts table can show for this chart over every selector choice.

    Follows factsApplier (applyFactSwaps.ts).
    """
    swaps = _swaps_of(chart_swap)
    init_form_data = chart_swap.get("initFormData")
    keys = dict.fromkeys(
        swap.get("formDataName")
        for swap in swaps
        if isinstance(swap.get("formDataName"), str) and swap.get("formDataName")
    )

    applied = form_data
    single_choices = []
    for key in keys:
        key_swaps = []
        key_values = []
        for swap in swaps:
            if swap.get("formDataName") != key:
                continue
            values = _selectable_values(swap, available_ids)
            if values:
                key_swaps.append(swap)
                key_values.append(values)
        if not key_swaps:
            continue
        if isinstance(applied.get(key), list):
            # an array field takes all selected values at once: selecting them all
            # gives the union of the choices
            applied = _apply_swaps(
                applied,
                key_swaps,
                [value for values in key_values for value in values],
                init_form_data,
                key,
            )
        else:
            applied = _apply_swaps(
                applied, key_swaps, [key_values[0][0]], init_form_data, key
            )
            single_choices.append((key, key_swaps, key_values[0][1:]))

    codes = _chart_fact_codes(applied)
    # a single field shows one value at a time: add the other choices field by field
    for key, key_swaps, other_values in single_choices:
        for value in other_values:
            choice = _apply_swaps(form_data, key_swaps, [value], init_form_data, key)
            codes.update(_chart_fact_codes({key: choice.get(key)}))
    return codes


def _prepare_order_sets(
    order_facts: list[dict] | None,
) -> tuple[set[str] | None, set[str] | None]:
    if order_facts is None:
        return None, None
    available_base_facts: set[str] = set()
    order_codes: set[str] = set()
    for fact in order_facts:
        if not isinstance(fact, dict):
            continue
        ext_code = fact.get("ext_code")
        if not isinstance(ext_code, str):
            continue
        order_codes.add(ext_code)
        if fact.get("fact_type") == BASE_FACT_TYPE:
            available_base_facts.add(ext_code)
    return available_base_facts, order_codes


def _dashboard_fact_codes_with_catalog(
    form_datas: Iterable[Any],
    json_metadata: Any,
    catalog: _FactsCatalog,
    available_base_facts: set[str] | None,
    order_codes: set[str] | None,
    chart_uuids: dict | None = None,
    folder_codes: set[str] | None = None,
) -> list[str]:
    if order_codes is not None and not order_codes:
        return []

    # without an order the dashboard applies no selector values (getAvailableSwapsData)
    chart_swaps = (
        _facts_chart_swaps(json_metadata) if available_base_facts is not None else []
    )
    available_ids = (
        _available_swap_ids(chart_swaps, catalog, available_base_facts)
        if chart_swaps and available_base_facts is not None
        else set()
    )

    codes: set[str] = set()
    if form_datas is not None:
        for form_data in form_datas:
            chart_swap = (
                _chart_swap_for(form_data, chart_swaps, chart_uuids or {})
                if chart_swaps and isinstance(form_data, dict)
                else None
            )
            if chart_swap is None:
                codes.update(_chart_fact_codes(form_data))
            else:
                codes.update(
                    _chart_codes_with_swaps(form_data, chart_swap, available_ids)
                )

    resolved = _resolve_bi_facts_with_catalog(codes, catalog)
    result = resolved & catalog.known_codes

    if order_codes is not None:
        result &= order_codes

    if folder_codes is not None:
        result = {code for code in result if code in folder_codes or "EFF" in code}
        result = {
            code for code in result if not SEARCH_EXCLUDED_SUFFIX_PATTERN.search(code)
        }

    return sorted(result)


def _char_weight(char: str) -> tuple[int, int, str]:
    if char in CYRILLIC_ORDER:
        return (2, CYRILLIC_ORDER.index(char), "")
    if "a" <= char <= "z":
        return (3, ord(char), "")
    if char in ICU_PUNCTUATION_ORDER:
        return (0, ICU_PUNCTUATION_ORDER.index(char), "")
    return (0 if not char.isalnum() else 4, 1000 + ord(char), "")


def _natural_name_key(name: Any) -> tuple:
    # same order as Intl.Collator("ru", numeric, base) on Russian and printable ASCII
    text = name if isinstance(name, str) else ""
    key: list[tuple[int, int, str]] = []
    parts = NUMBER_RUN_PATTERN.split(text.casefold().replace("ё", "е"))
    for index, part in enumerate(parts):
        if index % 2:
            # Compare digit runs by (length, digits) without int() to avoid
            # Python's 4300-digit int conversion limit on arbitrary input.
            stripped = part.lstrip("0") or "0"
            key.append((1, len(stripped), stripped))
        else:
            key.extend(_char_weight(char) for char in part)
    return tuple(key)


def _display_order_key(display_order: Any, name: Any) -> tuple:
    if isinstance(display_order, bool) or display_order is None:
        order_key = (2, 0.0, "")
    elif isinstance(display_order, (int, float)):
        order_key = (0, float(display_order), "")
    else:
        order_key = (1, 0.0, str(display_order))
    return (order_key, _natural_name_key(name))


def _folder_tree_fact_key(
    folders: list[dict], folder_links: list[dict], facts_by_code: dict[str, dict]
):
    """Sort key for fact codes in the order of the fact folders tree.

    Sibling folders and the facts of a folder go by display_order, empty ones
    last, then by name; a folder lists its facts before its subfolders. Facts
    outside the tree (no link, a link to a missing folder, a folder cut off from
    the root) go last, by name.
    """

    def fact_name(code: str) -> str:
        raw_name = (facts_by_code.get(code) or {}).get("sdesc_ru")
        return raw_name if isinstance(raw_name, str) and raw_name else code

    subfolders: dict[Any, list[dict]] = {}
    for folder in folders:
        if not isinstance(folder, dict) or folder.get("id") is None:
            continue
        subfolders.setdefault(folder.get("parent_id"), []).append(folder)
    links_by_folder: dict[Any, list[dict]] = {}
    for link in folder_links:
        if not isinstance(link, dict) or not isinstance(link.get("ext_code"), str):
            continue
        links_by_folder.setdefault(link.get("id_folder"), []).append(link)

    def sorted_children(parent_id: Any) -> list[dict]:
        return sorted(
            subfolders.get(parent_id, []),
            key=lambda f: (
                _display_order_key(f.get("display_order"), f.get("name") or ""),
                str(f["id"]),
            ),
        )

    positions: dict[str, int] = {}
    visited_folders: set[Any] = set()
    stack: list[dict] = list(reversed(sorted_children(None)))
    while stack:
        folder = stack.pop()
        folder_id = folder["id"]
        if folder_id in visited_folders:
            continue
        visited_folders.add(folder_id)
        for link in sorted(
            links_by_folder.get(folder_id, []),
            key=lambda link: (
                _display_order_key(
                    link.get("display_order"), fact_name(link["ext_code"])
                ),
                link["ext_code"],
            ),
        ):
            positions.setdefault(link["ext_code"], len(positions))
        stack.extend(reversed(sorted_children(folder_id)))

    return lambda code: (
        code not in positions,
        positions.get(code, 0),
        _natural_name_key(fact_name(code)),
        code,
    )


def build_dashboard_facts_index(
    dashboards: Iterable[dict],
    facts: list[dict],
    order_facts: list[dict] | None,
    folder_codes: set[str] | None = None,
    folders: list[dict] | None = None,
    folder_links: list[dict] | None = None,
) -> dict:
    """Facts of the available dashboards for the dashboards search.

    With folders and folder_links `facts` go in the folder tree order (see
    _folder_tree_fact_key); without them, by code.
    """
    catalog = _build_facts_catalog(facts)
    available_base_facts, order_codes = _prepare_order_sets(order_facts)
    facts_by_code = catalog.facts_by_code
    used_codes: set[str] = set()
    result_dashboards: list[dict] = []

    for dashboard in dashboards:
        if not isinstance(dashboard, dict):
            continue
        slices = dashboard.get("slices") or []
        codes = _dashboard_fact_codes_with_catalog(
            slices,
            dashboard.get("json_metadata"),
            catalog,
            available_base_facts,
            order_codes,
            dashboard.get("chart_uuids"),
            folder_codes,
        )
        if codes:
            result_dashboards.append({"id": dashboard.get("id"), "facts": codes})
            used_codes.update(codes)

    result_facts = [
        {
            "ext_code": code,
            "sdesc_ru": facts_by_code[code].get("sdesc_ru"),
        }
        for code in (
            sorted(used_codes)
            if folders is None or folder_links is None
            else sorted(
                used_codes,
                key=_folder_tree_fact_key(folders, folder_links, facts_by_code),
            )
        )
        if code in facts_by_code
    ]

    return {
        "facts": result_facts,
        "dashboards": result_dashboards,
    }
