"""MCP-интеграция: запуск stdio-сервера, конвертация инструментов, диспатч вызовов."""
import json
import logging
import os

from mcp import StdioServerParameters

logger = logging.getLogger("ai-insights.agent")

# обрезаем результат инструмента, чтобы контекст LLM не раздувался (и не рос
# квадратично за итерации цикла). 50 строк данных укладываются с запасом.
MAX_TOOL_RESULT_CHARS = int(os.environ.get("MCP_MAX_TOOL_RESULT_CHARS", "8000"))

# mcp_server.py лежит на уровень выше этого пакета (в корне ai-insights/)
_SERVICE_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def server_params() -> StdioServerParameters:
    """Параметры запуска MCP-сервера через stdio."""
    return StdioServerParameters(
        command="python",
        args=[os.path.join(_SERVICE_ROOT, "mcp_server.py")],
        env=dict(os.environ),
    )


def tools_to_openai(tools: list) -> list:
    """Конвертирует MCP-инструменты в спецификации function-calling для OpenAI."""
    return [
        {
            "type": "function",
            "function": {
                "name": tool.name,
                "description": tool.description or "",
                "parameters": tool.inputSchema or {"type": "object", "properties": {}},
            },
        }
        for tool in tools
    ]


def tool_result_to_text(content) -> str:
    """Извлекает текст из результата MCP-инструмента."""
    if isinstance(content, str):
        return content
    parts = []
    for block in content or []:
        text = getattr(block, "text", None)
        if isinstance(text, str):
            parts.append(text)
            continue
        dump = getattr(block, "model_dump_json", None)
        parts.append(dump() if callable(dump) else str(block))
    return "\n".join(parts)


def parse_tool_list(content) -> list:
    """Парсит результат инструмента, возвращающего СПИСОК.

    FastMCP сериализует ``list[dict]`` как НЕСКОЛЬКО TextContent-блоков (по одному на
    элемент). Старый код склеивал блоки через перевод строки и звал один ``json.loads``
    → ошибка «Extra data» → каталог датасетов/дашбордов оказывался пустым. Здесь
    парсим КАЖДЫЙ блок отдельно; фолбэк — единый JSON (строка или один блок с массивом,
    как в юнит-тестах)."""
    if isinstance(content, str):
        blocks = [content]
    else:
        blocks = [
            block.text
            for block in content or []
            if isinstance(getattr(block, "text", None), str)
        ]
    items: list = []
    for block in blocks:
        block = block.strip()
        if not block:
            continue
        try:
            parsed = json.loads(block)
        except json.JSONDecodeError:
            continue
        if isinstance(parsed, list):
            items.extend(parsed)
        else:
            items.append(parsed)
    return items


async def dispatch_tool(session, name: str, arguments_json, on_tool=None) -> str:
    """Выполняет один MCP-инструмент и возвращает обрезанный текст результата.

    Ошибки инструмента не роняют цикл — возвращаются текстом.
    """
    if on_tool is not None:
        await on_tool(name)
    try:
        arguments = json.loads(arguments_json or "{}")
        result = await session.call_tool(name, arguments=arguments)
        text = tool_result_to_text(result.content)
    except Exception as ex:  # noqa: BLE001
        # полную ошибку пишем в лог, но в контекст LLM отдаём обобщённый текст —
        # детали (URL/трейсы) не должны попадать в промпт/ответ пользователю
        logger.error("MCP-инструмент %s завершился ошибкой: %s", name, ex)
        text = f"инструмент {name} недоступен или вернул ошибку"
    return text[:MAX_TOOL_RESULT_CHARS]
