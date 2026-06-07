"""Юнит-тесты для сервиса AI Insights.

Запускать в Python 3.11-окружении сервиса:
    pip install pytest pytest-asyncio
    pytest -q
Тесты не требуют запущенного Superset и не используют его app-фикстуру.
"""
import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import app


class _AsyncCM:
    def __init__(self, value):
        self._value = value

    async def __aenter__(self):
        return self._value

    async def __aexit__(self, *exc):
        return False


# --- _tool_result_to_text -------------------------------------------------


def test_tool_result_to_text_passthrough_string():
    assert app._tool_result_to_text("hello") == "hello"


def test_tool_result_to_text_joins_text_blocks():
    blocks = [SimpleNamespace(text="line a"), SimpleNamespace(text="line b")]
    assert app._tool_result_to_text(blocks) == "line a\nline b"


def test_tool_result_to_text_uses_model_dump_when_no_text():
    class Block:
        text = None

        def model_dump_json(self):
            return '{"k": 1}'

    assert app._tool_result_to_text([Block()]) == '{"k": 1}'


def test_tool_result_to_text_handles_none():
    assert app._tool_result_to_text(None) == ""


# --- _tools_to_openai -----------------------------------------------------


def test_tools_to_openai_maps_fields():
    tool = SimpleNamespace(name="t", description="d", inputSchema={"type": "object"})
    assert app._tools_to_openai([tool]) == [
        {
            "type": "function",
            "function": {
                "name": "t",
                "description": "d",
                "parameters": {"type": "object"},
            },
        }
    ]


def test_tools_to_openai_applies_defaults():
    tool = SimpleNamespace(name="t", description=None, inputSchema=None)
    fn = app._tools_to_openai([tool])[0]["function"]
    assert fn["description"] == ""
    assert fn["parameters"] == {"type": "object", "properties": {}}


# --- _run (агентный цикл) -------------------------------------------------


def test_run_tool_loop(monkeypatch):
    """Цикл вызывает инструмент, передаёт извлечённый текст обратно и возвращает
    объяснения, разобранные из финального JSON-ответа модели."""
    tool = SimpleNamespace(
        name="get_dashboard_charts", description="", inputSchema={"type": "object"}
    )
    block = SimpleNamespace(text='[{"id": 1, "slice_name": "Sales"}]')
    session = MagicMock()
    session.initialize = AsyncMock()
    session.list_tools = AsyncMock(return_value=SimpleNamespace(tools=[tool]))
    session.call_tool = AsyncMock(return_value=SimpleNamespace(content=[block]))

    monkeypatch.setattr(app, "stdio_client", lambda params: _AsyncCM(("r", "w")))
    monkeypatch.setattr(app, "ClientSession", lambda r, w: _AsyncCM(session))

    tool_call = SimpleNamespace(
        id="call_1",
        function=SimpleNamespace(
            name="get_dashboard_charts", arguments='{"dashboard_id": 1}'
        ),
    )
    resp_tool = SimpleNamespace(
        choices=[
            SimpleNamespace(
                message=SimpleNamespace(tool_calls=[tool_call], content=None)
            )
        ]
    )
    resp_final = SimpleNamespace(
        choices=[
            SimpleNamespace(
                message=SimpleNamespace(
                    tool_calls=None,
                    content='{"explanations": {"1": "рост 12%"}}',
                )
            )
        ]
    )
    openai_client = MagicMock()
    openai_client.chat.completions.create = AsyncMock(
        side_effect=[resp_tool, resp_final]
    )
    monkeypatch.setattr(app, "AsyncOpenAI", lambda **kw: openai_client)

    result = asyncio.run(app._run(1))

    assert result == {"1": "рост 12%"}
    session.call_tool.assert_awaited_once_with(
        "get_dashboard_charts", arguments={"dashboard_id": 1}
    )
    tool_message = (
        openai_client.chat.completions.create.call_args_list[1].kwargs["messages"][-1]
    )
    assert tool_message["role"] == "tool"
    assert tool_message["content"] == '[{"id": 1, "slice_name": "Sales"}]'


def test_run_returns_empty_without_explanations(monkeypatch):
    session = MagicMock()
    session.initialize = AsyncMock()
    session.list_tools = AsyncMock(return_value=SimpleNamespace(tools=[]))
    monkeypatch.setattr(app, "stdio_client", lambda params: _AsyncCM(("r", "w")))
    monkeypatch.setattr(app, "ClientSession", lambda r, w: _AsyncCM(session))

    resp = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(tool_calls=None, content="{}"))]
    )
    openai_client = MagicMock()
    openai_client.chat.completions.create = AsyncMock(return_value=resp)
    monkeypatch.setattr(app, "AsyncOpenAI", lambda **kw: openai_client)

    assert asyncio.run(app._run(99)) == {}
