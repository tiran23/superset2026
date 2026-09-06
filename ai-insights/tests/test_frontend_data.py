"""Тесты нормализации данных графиков, присланных фронтендом (канал А)."""
from core.frontend_data import ChartsIndex


def _item(cid=5, **kw):
    base = {
        "chart_id": cid,
        "slice_name": "Топ",
        "viz_type": "pie",
        "colnames": ["name", "cnt"],
        "rows": [{"name": "A", "cnt": 3}],
        "total_rows": 1,
        "truncated": False,
        "filters_applied": True,
    }
    base.update(kw)
    return base


def test_index_builds_and_serves_tool_payload():
    idx = ChartsIndex([_item()])
    payload = idx.tool_payload(5)
    assert payload["source"] == "screen"
    assert payload["result"][0]["data"] == [{"name": "A", "cnt": 3}]
    assert "фильтров" in payload["note"]


def test_index_misses():
    idx = ChartsIndex([_item()])
    assert idx.tool_payload(99) is None
    assert ChartsIndex(None).tool_payload(5) is None


def test_index_isoformats_epoch_time_column():
    # 1704067200000 = 2024-01-01 UTC: иначе модель диктует голые миллисекунды
    idx = ChartsIndex(
        [_item(colnames=["__timestamp", "cnt"],
               rows=[{"__timestamp": 1704067200000, "cnt": 3}])]
    )
    assert idx.tool_payload(5)["result"][0]["data"][0]["__timestamp"] == "2024-01-01"
    assert "2024-01-01" in idx.prompt_block()


def test_prompt_block_lists_charts():
    idx = ChartsIndex([_item(), _item(cid=6, slice_name="Второй", truncated=True)])
    block = idx.prompt_block(max_rows=10)
    assert "Топ" in block and "Второй" in block
    assert "обрезаны" in block
