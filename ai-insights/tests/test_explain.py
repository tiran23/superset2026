"""Тесты объяснений по графикам (features/explain.py)."""
import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import core.llm as llm
import features.explain as explain
from conftest import AsyncCM as _AsyncCM


def test_explain_run_returns_explanations(monkeypatch):
    tool = SimpleNamespace(
        name="get_dashboard_charts", description="", inputSchema={"type": "object"}
    )
    block = SimpleNamespace(text='[{"id": 1, "slice_name": "Sales"}]')
    session = MagicMock()
    session.initialize = AsyncMock()
    session.list_tools = AsyncMock(return_value=SimpleNamespace(tools=[tool]))
    session.call_tool = AsyncMock(return_value=SimpleNamespace(content=[block]))

    resp = SimpleNamespace(
        choices=[
            SimpleNamespace(
                message=SimpleNamespace(
                    tool_calls=None,
                    content='{"explanations": {"1": "рост выручки"}}',
                )
            )
        ]
    )
    client = MagicMock()
    client.chat.completions.create = AsyncMock(return_value=resp)
    monkeypatch.setattr(llm, "get_client", lambda: client)
    monkeypatch.setattr(llm, "explain_model", lambda: "m")

    cm = _AsyncCM((MagicMock(), MagicMock()))
    monkeypatch.setattr("features.explain.stdio_client", lambda p: cm)
    monkeypatch.setattr("features.explain.ClientSession", lambda r, w: _AsyncCM(session))

    result = asyncio.run(explain.run(1))
    assert result == {"1": "рост выручки"}


def test_explain_run_returns_empty_without_tools(monkeypatch):
    session = MagicMock()
    session.initialize = AsyncMock()
    session.list_tools = AsyncMock(return_value=SimpleNamespace(tools=[]))

    monkeypatch.setattr(llm, "get_client", lambda: MagicMock())
    monkeypatch.setattr(llm, "explain_model", lambda: "m")

    cm = _AsyncCM((MagicMock(), MagicMock()))
    monkeypatch.setattr("features.explain.stdio_client", lambda p: cm)
    monkeypatch.setattr("features.explain.ClientSession", lambda r, w: _AsyncCM(session))

    result = asyncio.run(explain.run(1))
    assert result == {}
