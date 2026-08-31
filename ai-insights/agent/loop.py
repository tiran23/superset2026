"""Tool-calling циклы агента: синхронный JSON и стриминговый plain-text варианты."""
import logging
import os
from typing import Optional

from agent.mcp import dispatch_tool

logger = logging.getLogger("ai-insights.agent")

MAX_TOOL_ITERATIONS = int(os.environ.get("AI_MAX_TOOL_ITERATIONS", "10"))
# Сколько подряд «пустых» итераций (только повторные вызовы) терпим до прерывания.
# Дефолт 3 (не 2): при 2 один лишний повтор инструмента почти исчерпывал лимит и
# давал спорадический фолбэк «не удалось собрать данные» (док 08, D4).
STALL_LIMIT = int(os.environ.get("AI_STALL_LIMIT", "3"))


async def _execute_tool_calls(session, calls, seen: dict, on_tool=None, override=None):
    """Выполняет список вызовов инструментов с дедупликацией.

    Повторный ``(name, args)`` берётся из ``seen`` без обращения к MCP.
    ``override`` — async-перехватчик ``(name, arguments_json) -> str | None``:
    вернул строку — она идёт вместо обращения к MCP.
    Возвращает ``(tool_messages, num_new)``: num_new == 0 — застой.
    """
    tool_messages = []
    num_new = 0
    for call_id, name, arguments_json in calls:
        if override is not None:
            replaced = await override(name, arguments_json)
            if replaced is not None:
                num_new += 1
                tool_messages.append(
                    {"role": "tool", "tool_call_id": call_id, "content": replaced}
                )
                continue
        signature = f"{name}:{arguments_json}"
        if signature in seen:
            text = seen[signature]
        else:
            num_new += 1
            text = await dispatch_tool(session, name, arguments_json, on_tool)
            seen[signature] = text
        tool_messages.append(
            {"role": "tool", "tool_call_id": call_id, "content": text}
        )
    return tool_messages, num_new


async def run_tool_loop(
    client, model, session, messages, openai_tools, *, on_tool=None, max_tokens=None,
    tool_override=None,
) -> Optional[str]:
    """JSON tool-calling цикл (для /explain и REST /chat).

    Возвращает финальный content или None при достижении предела итераций.
    """
    seen: dict = {}
    stall = 0
    for _ in range(MAX_TOOL_ITERATIONS):
        kwargs = {
            "model": model,
            "messages": messages,
            "response_format": {"type": "json_object"},
        }
        if openai_tools:
            kwargs["tools"] = openai_tools
        if max_tokens:
            kwargs["max_tokens"] = max_tokens
        response = await client.chat.completions.create(**kwargs)
        message = response.choices[0].message

        if not message.tool_calls:
            return message.content

        messages.append(message)
        calls = [
            (c.id, c.function.name, c.function.arguments) for c in message.tool_calls
        ]
        tool_messages, num_new = await _execute_tool_calls(
            session, calls, seen, on_tool, override=tool_override
        )
        messages.extend(tool_messages)

        if num_new == 0:
            stall += 1
            if stall >= STALL_LIMIT:
                logger.warning("agent: остановка из-за повторяющихся вызовов инструментов")
                return None
        else:
            stall = 0

    logger.warning(
        "agent: достигнут предел итераций (%d) без финального ответа", MAX_TOOL_ITERATIONS
    )
    return None


async def run_tool_loop_stream(
    client, model, session, messages, openai_tools, *, on_token, on_tool=None,
    max_tokens=None, tool_override=None,
) -> Optional[str]:
    """Стриминговый tool-calling цикл: токены ответа в реальном времени.

    Промежуточные итерации (вызовы инструментов) токенов не дают.
    Возвращает финальный текст или None при достижении предела итераций.
    """
    seen: dict = {}
    stall = 0
    for _ in range(MAX_TOOL_ITERATIONS):
        kwargs = {"model": model, "messages": messages, "stream": True}
        if openai_tools:
            kwargs["tools"] = openai_tools
        if max_tokens:
            kwargs["max_tokens"] = max_tokens
        stream = await client.chat.completions.create(**kwargs)

        content = ""
        tool_calls: dict = {}  # index -> {id, name, args}
        async for chunk in stream:
            if not chunk.choices:
                continue
            delta = chunk.choices[0].delta
            if delta is None:
                continue
            if getattr(delta, "content", None):
                content += delta.content
                await on_token(delta.content)
            for tc in getattr(delta, "tool_calls", None) or []:
                slot = tool_calls.setdefault(
                    tc.index, {"id": None, "name": "", "args": ""}
                )
                if tc.id:
                    slot["id"] = tc.id
                fn = getattr(tc, "function", None)
                if fn is not None:
                    if fn.name:
                        slot["name"] += fn.name
                    if fn.arguments:
                        slot["args"] += fn.arguments

        if not tool_calls:
            return content

        ordered = [tool_calls[i] for i in sorted(tool_calls)]
        messages.append(
            {
                "role": "assistant",
                "content": content or None,
                "tool_calls": [
                    {
                        "id": s["id"],
                        "type": "function",
                        "function": {"name": s["name"], "arguments": s["args"]},
                    }
                    for s in ordered
                ],
            }
        )
        calls = [(s["id"], s["name"], s["args"]) for s in ordered]
        tool_messages, num_new = await _execute_tool_calls(
            session, calls, seen, on_tool, override=tool_override
        )
        messages.extend(tool_messages)

        if num_new == 0:
            stall += 1
            if stall >= STALL_LIMIT:
                logger.warning("agent: остановка стрима из-за повторяющихся вызовов")
                return None
        else:
            stall = 0

    logger.warning(
        "agent: стрим достиг предела итераций (%d) без финального ответа",
        MAX_TOOL_ITERATIONS,
    )
    return None
