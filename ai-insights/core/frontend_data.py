"""Данные графиков, присланные фронтендом (канал точных цифр).

Это фактически отрисованные строки открытого дашборда: после buildQuery
плагина, фильтров дашборда и подмен фактов. Для этих графиков они точнее
всего, что может собрать сервер, поэтому перехватывают get_chart_data
и заменяют pre-fetch.
"""
import json
from typing import Optional

from core import time_values


class ChartsIndex:
    def __init__(self, items: Optional[list]) -> None:
        self._by_id: dict = {}
        for item in items or []:
            if isinstance(item, dict) and item.get("chart_id") is not None:
                # время с экрана приходит epoch-миллисекундами, как и из MCP:
                # нормализуем на входе, чтобы обе ветки промпта видели даты
                time_values.isoformat_rows(item.get("rows"))
                self._by_id[int(item["chart_id"])] = item

    def __bool__(self) -> bool:
        return bool(self._by_id)

    def tool_payload(self, chart_id) -> Optional[dict]:
        """Ответ в формате get_chart_data из фронт-данных (или None)."""
        item = self._by_id.get(int(chart_id)) if chart_id is not None else None
        if item is None:
            return None
        note = (
            "Данные получены С ЭКРАНА пользователя (с учётом фильтров дашборда"
            " и текущих настроек) — это самые точные данные этого графика."
        )
        if item.get("truncated"):
            note += (
                f" Строки обрезаны: показано {len(item.get('rows') or [])}"
                f" из {item.get('total_rows')}."
            )
        return {
            "source": "screen",
            "note": note,
            "result": [
                {
                    "data": item.get("rows") or [],
                    "colnames": item.get("colnames") or [],
                }
            ],
        }

    def prompt_block(self, max_rows: int = 12) -> str:
        """Компактный блок для системного промпта синтеза (замена pre-fetch)."""
        if not self._by_id:
            return ""
        lines = []
        for item in self._by_id.values():
            name = item.get("slice_name") or f"график {item.get('chart_id')}"
            viz = item.get("viz_type") or ""
            rows = (item.get("rows") or [])[:max_rows]
            shown = json.dumps(rows, ensure_ascii=False)
            suffix = ""
            if item.get("truncated") or len(item.get("rows") or []) > max_rows:
                suffix = f" (строки обрезаны, всего {item.get('total_rows')})"
            lines.append(f"- «{name}» ({viz}){suffix}: {shown}")
        return (
            "ДАННЫЕ графиков С ЭКРАНА пользователя (учитывают фильтры дашборда;"
            " отвечай ПО НИМ цифрами):\n" + "\n".join(lines)
        )
