"""Тесты объяснений по графикам (features/explain.py): per-chart генерация."""
import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import core.llm as llm
import features.explain as explain
from conftest import AsyncCM as _AsyncCM

_DASHBOARD = (
    '{"charts": [{"id": 11, "slice_name": "Выручка", "viz_type": "line"}, '
    '{"id": 12, "slice_name": "Клиенты", "viz_type": "table"}]}'
)


def _block(text):
    return SimpleNamespace(content=[SimpleNamespace(text=text)])


def _session():
    """MCP-сессия: get_dashboard → 2 чарта, дальше get_chart_data → строки."""
    session = MagicMock()
    session.initialize = AsyncMock()

    async def call_tool(name, arguments=None):
        if name == "get_dashboard":
            return _block(_DASHBOARD)
        return _block('{"result": [{"data": [{"v": 1}]}]}')

    session.call_tool = AsyncMock(side_effect=call_tool)
    return session


def _mount(monkeypatch, client, session):
    monkeypatch.setattr(llm, "get_client", lambda: client)
    monkeypatch.setattr(llm, "explain_model", lambda: "m")
    monkeypatch.setattr(
        "features.explain.stdio_client", lambda p: _AsyncCM((MagicMock(), MagicMock()))
    )
    monkeypatch.setattr(
        "features.explain.ClientSession", lambda r, w: _AsyncCM(session)
    )


def _client(texts=None, fail_first=False):
    client = MagicMock()
    state = {"n": 0}

    async def create(**kwargs):
        state["n"] += 1
        if fail_first and state["n"] == 1:
            raise RuntimeError("модель недоступна")
        return SimpleNamespace(
            choices=[
                SimpleNamespace(
                    message=SimpleNamespace(content=f"объяснение {state['n']}")
                )
            ]
        )

    client.chat.completions.create = AsyncMock(side_effect=create)
    return client


def test_explain_returns_text_per_chart(monkeypatch):
    client = _client()
    _mount(monkeypatch, client, _session())
    result = asyncio.run(explain.run(1))
    assert set(result.keys()) == {"11", "12"}
    assert result["11"].startswith("объяснение")


def test_explain_emits_progress(monkeypatch):
    client = _client()
    _mount(monkeypatch, client, _session())
    events = []

    async def emit(e):
        events.append(e)

    asyncio.run(explain.run(1, emit=emit))
    kinds = [e["type"] for e in events]
    assert kinds.count("explanation") == 2
    assert {"type": "total", "count": 2} in events


def test_explain_survives_single_chart_failure(monkeypatch):
    client = _client(fail_first=True)
    _mount(monkeypatch, client, _session())
    result = asyncio.run(explain.run(1))
    assert len(result) == 1  # упавший чарт пропущен, остальные объяснены


def test_explain_returns_empty_without_charts(monkeypatch):
    session = MagicMock()
    session.initialize = AsyncMock()
    session.call_tool = AsyncMock(return_value=_block('{"charts": []}'))
    _mount(monkeypatch, _client(), session)
    assert asyncio.run(explain.run(1)) == {}
