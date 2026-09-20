from __future__ import annotations

from typing import Any, TYPE_CHECKING

from pandas import MultiIndex

from superset.korus_plugin.excel.excel_typing import FormData

if TYPE_CHECKING:
    from pandas import DataFrame

FACT_STAR = "*"
# сноска к звёздочке, дублирует текст сноски на дашборде (NativeFilterView.tsx)
FACT_STAR_NOTE = "*Данный факт рассчитан оценочно"


def extract_starred_fact_labels(form_data: FormData) -> set[str]:
    # подписи оценочных фактов приходят готовыми с фронта (buildDashboardExcelPayload.ts),
    # там же они резолвятся из ext_code через справочник фактов
    labels = (form_data or {}).get("excelStarredFactLabels") or []
    return {label for label in labels if isinstance(label, str) and label}


def put_fact_star_note(
    headers: list[dict[str, Any]],
    separator_sorts: set[Any],
    note_text: str,
) -> None:
    # сноска занимает последнюю пустую строку-разделитель: она идёт прямо перед
    # заголовком, а строки-разделители с текстом ("Выбранные селекторы:")
    # перетирать нельзя
    note_row = next(
        (
            header for header in sorted(headers, key=lambda row: row['Sort'], reverse=True)
            if header['Sort'] in separator_sorts and not header['Name']
        ),
        None,
    )
    if note_row is not None:
        note_row['Name'] = note_text
        return

    sorts = [header['Sort'] for header in headers]
    headers.append({
        'Name': note_text,
        'Value': "",
        'Sort': (max(sorts) if sorts else 0) + 0.5,
    })


def add_fact_star(df: DataFrame, starred_labels: set[str]) -> DataFrame:
    # звёздочка ставится последней: сортировки, лимиты и пивот работают
    # по исходным подписям фактов
    if not starred_labels or df is None or df.empty:
        return df

    def star(value):
        return f"{value}{FACT_STAR}" if value in starred_labels else value

    if isinstance(df.columns, MultiIndex):
        df.columns = MultiIndex.from_tuples(
            [tuple(star(part) for part in column) for column in df.columns],
            names=df.columns.names,
        )
    else:
        df.columns = [star(column) for column in df.columns]

    return df
