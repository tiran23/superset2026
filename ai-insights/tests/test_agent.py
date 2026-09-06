"""Тесты агентного цикла (agent.py): конвертация инструментов и tool-loop."""
import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import agent
import agent.loop
import agent.mcp
from conftest import AsyncStream, delta


def test_dispatch_tool_sanitizes_error_detail():
    # ошибки инструмента не должны утекать деталями (URL/трейс) в контекст модели
    session = MagicMock()
    session.call_tool = AsyncMock(
        side_effect=RuntimeError("secret http://internal:8088 failed")
    )
    text = asyncio.run(agent.mcp.dispatch_tool(session, "get_dataset", "{}"))
    assert "недоступен или вернул ошибку" in text
    assert "secret" not in text and "internal" not in text


def test_parse_tool_list_single_block_array():
    # один блок с JSON-массивом (строковый результат / юнит-тесты)
    content = [SimpleNamespace(text='[{"id": 1}, {"id": 2}]')]
    assert agent.parse_tool_list(content) == [{"id": 1}, {"id": 2}]


def test_parse_tool_list_multiple_blocks():
    # FastMCP сериализует список как НЕСКОЛЬКО блоков (по объекту в каждом) — раньше
    # склейка + json.loads давала «Extra data» и пустой каталог
    content = [
        SimpleNamespace(text='{"id": 1, "name": "a"}'),
        SimpleNamespace(text='{"id": 2, "name": "b"}'),
    ]
    assert agent.parse_tool_list(content) == [
        {"id": 1, "name": "a"},
        {"id": 2, "name": "b"},
    ]


def test_parse_tool_list_skips_unparseable_blocks():
    content = [SimpleNamespace(text='{"id": 1}'), SimpleNamespace(text="не json")]
    assert agent.parse_tool_list(content) == [{"id": 1}]


# --- tool_result_to_text --------------------------------------------------


def test_tool_result_to_text_passthrough_string():
    assert agent.tool_result_to_text("hello") == "hello"


def test_tool_result_to_text_joins_text_blocks():
    blocks = [SimpleNamespace(text="line a"), SimpleNamespace(text="line b")]
    assert agent.tool_result_to_text(blocks) == "line a\nline b"


def test_tool_result_to_text_uses_model_dump_when_no_text():
    class Block:
        text = None

        def model_dump_json(self):
            return '{"k": 1}'

    assert agent.tool_result_to_text([Block()]) == '{"k": 1}'


def test_tool_result_to_text_handles_none():
    assert agent.tool_result_to_text(None) == ""


# --- tools_to_openai ------------------------------------------------------


def test_tools_to_openai_maps_fields():
    tool = SimpleNamespace(name="t", description="d", inputSchema={"type": "object"})
    assert agent.tools_to_openai([tool]) == [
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
    fn = agent.tools_to_openai([tool])[0]["function"]
    assert fn["description"] == ""
    assert fn["parameters"] == {"type": "object", "properties": {}}


# --- run_tool_loop --------------------------------------------------------


def test_run_tool_loop_dispatches_tool_then_returns_final():
    tool_call = SimpleNamespace(
        id="call_1",
        function=SimpleNamespace(
            name="get_dashboard_charts", arguments='{"dashboard_id": 1}'
        ),
    )
    resp_tool = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(tool_calls=[tool_call], content=None))]
    )
    resp_final = SimpleNamespace(
        choices=[
            SimpleNamespace(
                message=SimpleNamespace(
                    tool_calls=None, content='{"explanations": {"1": "рост"}}'
                )
            )
        ]
    )
    client = MagicMock()
    client.chat.completions.create = AsyncMock(side_effect=[resp_tool, resp_final])
    block = SimpleNamespace(text='[{"id": 1}]')
    session = MagicMock()
    session.call_tool = AsyncMock(return_value=SimpleNamespace(content=[block]))

    messages = [{"role": "user", "content": "go"}]
    tools = [{"type": "function", "function": {"name": "get_dashboard_charts"}}]
    content = asyncio.run(agent.run_tool_loop(client, "m", session, messages, tools))

    assert content == '{"explanations": {"1": "рост"}}'
    session.call_tool.assert_awaited_once_with(
        "get_dashboard_charts", arguments={"dashboard_id": 1}
    )
    assert messages[-1]["role"] == "tool"
    assert messages[-1]["content"] == '[{"id": 1}]'


def test_run_tool_loop_returns_none_on_iteration_limit(monkeypatch):
    monkeypatch.setattr(agent.loop, "MAX_TOOL_ITERATIONS", 2)
    tool_call = SimpleNamespace(
        id="c", function=SimpleNamespace(name="t", arguments="{}")
    )
    resp = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(tool_calls=[tool_call], content=None))]
    )
    client = MagicMock()
    client.chat.completions.create = AsyncMock(return_value=resp)
    session = MagicMock()
    session.call_tool = AsyncMock(return_value=SimpleNamespace(content=[SimpleNamespace(text="x")]))

    tools = [{"type": "function", "function": {"name": "t"}}]
    content = asyncio.run(
        agent.run_tool_loop(client, "m", session, [{"role": "user", "content": "go"}], tools)
    )
    assert content is None


# --- run_tool_loop_stream (token-streaming) -------------------------------


def test_run_tool_loop_stream_emits_tokens_and_returns_text():
    stream = AsyncStream([delta("дан"), delta("ные")])
    client = MagicMock()
    client.chat.completions.create = AsyncMock(return_value=stream)
    session = MagicMock()

    tokens = []

    async def on_token(text):
        tokens.append(text)

    content = asyncio.run(
        agent.run_tool_loop_stream(
            client, "m", session, [{"role": "user", "content": "q"}], [], on_token=on_token
        )
    )
    assert content == "данные"
    assert "".join(tokens) == "данные"


def test_run_tool_loop_stream_reassembles_tool_call_then_answers():
    # вызов инструмента приходит фрагментами (имя в первом, аргументы — частями)
    tc1 = SimpleNamespace(
        index=0, id="c1", function=SimpleNamespace(name="get_dataset", arguments='{"dataset')
    )
    tc2 = SimpleNamespace(
        index=0, id=None, function=SimpleNamespace(name=None, arguments='_id": 1}')
    )
    stream_tool = AsyncStream([delta(None, [tc1]), delta(None, [tc2])])
    stream_answer = AsyncStream([delta("ответ")])
    client = MagicMock()
    client.chat.completions.create = AsyncMock(side_effect=[stream_tool, stream_answer])
    session = MagicMock()
    session.call_tool = AsyncMock(
        return_value=SimpleNamespace(content=[SimpleNamespace(text='{"rows": 1}')])
    )

    tools_called = []

    async def on_tool(name):
        tools_called.append(name)

    async def on_token(text):
        pass

    tools = [{"type": "function", "function": {"name": "get_dataset"}}]
    content = asyncio.run(
        agent.run_tool_loop_stream(
            client,
            "m",
            session,
            [{"role": "user", "content": "q"}],
            tools,
            on_token=on_token,
            on_tool=on_tool,
        )
    )
    assert content == "ответ"
    assert tools_called == ["get_dataset"]
    session.call_tool.assert_awaited_once_with("get_dataset", arguments={"dataset_id": 1})


# --- защита от перерасхода и тупиков --------------------------------------


def _tool_completion():
    tc = SimpleNamespace(id="c", function=SimpleNamespace(name="t", arguments="{}"))
    return SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(tool_calls=[tc], content=None))]
    )


def _final_completion(text):
    return SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(tool_calls=None, content=text))]
    )


def test_run_tool_loop_dedupes_repeated_tool_call():
    # модель дважды зовёт один и тот же инструмент с теми же аргументами, затем отвечает
    client = MagicMock()
    client.chat.completions.create = AsyncMock(
        side_effect=[_tool_completion(), _tool_completion(), _final_completion("ok")]
    )
    session = MagicMock()
    session.call_tool = AsyncMock(
        return_value=SimpleNamespace(content=[SimpleNamespace(text="x")])
    )
    tools = [{"type": "function", "function": {"name": "t"}}]

    content = asyncio.run(
        agent.run_tool_loop(client, "m", session, [{"role": "user", "content": "go"}], tools)
    )
    assert content == "ok"
    # повтор взят из кеша — инструмент выполнен один раз
    assert session.call_tool.await_count == 1


def test_run_tool_loop_breaks_on_repeated_stall(monkeypatch):
    monkeypatch.setattr(agent.loop, "MAX_TOOL_ITERATIONS", 10)
    monkeypatch.setattr(agent.loop, "STALL_LIMIT", 2)
    client = MagicMock()
    client.chat.completions.create = AsyncMock(return_value=_tool_completion())
    session = MagicMock()
    session.call_tool = AsyncMock(
        return_value=SimpleNamespace(content=[SimpleNamespace(text="x")])
    )
    tools = [{"type": "function", "function": {"name": "t"}}]

    content = asyncio.run(
        agent.run_tool_loop(client, "m", session, [{"role": "user", "content": "go"}], tools)
    )
    assert content is None
    # инструмент выполнен один раз, цикл прерван по застою (не дошёл до предела в 10)
    assert session.call_tool.await_count == 1
    assert client.chat.completions.create.await_count == 3


def test_run_tool_loop_override_replaces_tool_call():
    client = MagicMock()
    client.chat.completions.create = AsyncMock(
        side_effect=[_tool_completion(), _final_completion("ok")]
    )
    session = MagicMock()
    session.call_tool = AsyncMock()
    tools = [{"type": "function", "function": {"name": "t"}}]
    messages = [{"role": "user", "content": "go"}]

    async def override(name, arguments_json):
        return "подменённый результат"

    content = asyncio.run(
        agent.run_tool_loop(
            client, "m", session, messages, tools, tool_override=override
        )
    )
    assert content == "ok"
    # перехваченный вызов до MCP не доходит
    assert session.call_tool.await_count == 0
    assert messages[-1]["content"] == "подменённый результат"


def test_run_tool_loop_override_repeat_counts_as_stall(monkeypatch):
    # подменённый результат тоже кладётся в seen: иначе повторный вызов каждый раз
    # считался «новым» и цикл крутился до предела итераций вместо остановки по застою
    monkeypatch.setattr(agent.loop, "MAX_TOOL_ITERATIONS", 10)
    monkeypatch.setattr(agent.loop, "STALL_LIMIT", 2)
    client = MagicMock()
    client.chat.completions.create = AsyncMock(return_value=_tool_completion())
    session = MagicMock()
    session.call_tool = AsyncMock()
    calls = {"n": 0}

    async def override(name, arguments_json):
        calls["n"] += 1
        return "подменённый результат"

    content = asyncio.run(
        agent.run_tool_loop(
            client, "m", session, [{"role": "user", "content": "go"}],
            [{"type": "function", "function": {"name": "t"}}],
            tool_override=override,
        )
    )
    assert content is None  # остановка по застою, а не по пределу итераций
    assert calls["n"] == 1
    assert client.chat.completions.create.await_count == 3


def test_run_tool_loop_override_result_is_capped():
    # подменённый результат обрезается тем же потолком, что и ответ MCP-инструмента
    client = MagicMock()
    client.chat.completions.create = AsyncMock(
        side_effect=[_tool_completion(), _final_completion("ok")]
    )
    messages = [{"role": "user", "content": "go"}]

    async def override(name, arguments_json):
        return "x" * (agent.MAX_TOOL_RESULT_CHARS + 100)

    asyncio.run(
        agent.run_tool_loop(
            client, "m", MagicMock(), messages,
            [{"type": "function", "function": {"name": "t"}}],
            tool_override=override,
        )
    )
    assert len(messages[-1]["content"]) == agent.MAX_TOOL_RESULT_CHARS


def test_run_tool_loop_override_none_falls_through_to_mcp():
    client = MagicMock()
    client.chat.completions.create = AsyncMock(
        side_effect=[_tool_completion(), _final_completion("ok")]
    )
    session = MagicMock()
    session.call_tool = AsyncMock(
        return_value=SimpleNamespace(content=[SimpleNamespace(text="x")])
    )
    tools = [{"type": "function", "function": {"name": "t"}}]

    async def override(name, arguments_json):
        return None

    asyncio.run(
        agent.run_tool_loop(
            client, "m", session, [{"role": "user", "content": "go"}], tools,
            tool_override=override,
        )
    )
    assert session.call_tool.await_count == 1


def test_run_tool_loop_passes_max_tokens():
    client = MagicMock()
    client.chat.completions.create = AsyncMock(return_value=_final_completion("{}"))
    asyncio.run(
        agent.run_tool_loop(
            client, "m", MagicMock(), [{"role": "user", "content": "q"}], [], max_tokens=123
        )
    )
    assert client.chat.completions.create.call_args.kwargs["max_tokens"] == 123
