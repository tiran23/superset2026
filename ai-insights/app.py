"""Сервис AI Insights (Python 3.11).

Предоставляет ``POST /explain {dashboard_id}`` и возвращает объяснения по каждому
графику ``{chart_id: text}``. Внутри — MCP-клиент (агентный цикл OpenAI), который
запускает ``mcp_server.py`` через stdio и позволяет модели получать данные графиков
через MCP-инструменты. Superset (Python 3.9) обращается к этому сервису как к
тонкому HTTP-прокси — именно поэтому зависимости openai/mcp живут здесь, а не в
образе Superset.
"""
import json
import logging
import os

import httpx
from fastapi import FastAPI
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from openai import AsyncOpenAI
from pydantic import BaseModel

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("ai-insights")

MAX_TOOL_ITERATIONS = 8
# обрезаем один результат инструмента, чтобы контекст оставался компактным
MAX_TOOL_RESULT_CHARS = 20000

SYSTEM_PROMPT = (
    "Ты ассистент BI-аналитики. Для дашборда id={dashboard_id} объясни простым "
    "русским языком цифры на каждом графике: ключевые значения, динамику, "
    "аномалии. Данные получай через доступные инструменты (сначала узнай состав "
    "графиков дашборда, затем их данные). Верни СТРОГО JSON-объект вида "
    '{{"explanations": {{"<chart_id>": "<короткое объяснение>"}}}} без markdown. '
    "Ключи — реальные id графиков из ответов инструментов."
)

_HERE = os.path.dirname(os.path.abspath(__file__))

app = FastAPI(title="Superset AI Insights")


class ExplainRequest(BaseModel):
    dashboard_id: int


def _tools_to_openai(tools: list) -> list:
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


def _tool_result_to_text(content) -> str:
    """Извлекает текст из результата MCP-инструмента.

    ``CallToolResult.content`` — это список блоков контента (TextContent, ...),
    а не строка, поэтому собираем текст из блоков, а не сериализуем их repr.
    """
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


def _server_params() -> StdioServerParameters:
    return StdioServerParameters(
        command="python",
        args=[os.path.join(_HERE, "mcp_server.py")],
        env=dict(os.environ),
    )


async def _run(dashboard_id: int) -> dict:
    proxy_url = os.environ.get("SOCKS5_PROXY")
    http_client = httpx.AsyncClient(proxy=proxy_url) if proxy_url else None
    client = AsyncOpenAI(
        api_key=os.environ.get("OPENAI_API_KEY", ""),
        base_url=os.environ.get("OPENAI_BASE_URL") or None,
        http_client=http_client,
    )
    model = os.environ.get("OPENAI_MODEL", "gpt-4o-mini")

    async with stdio_client(_server_params()) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            tools = (await session.list_tools()).tools
            openai_tools = _tools_to_openai(tools)
            if not openai_tools:
                # OpenAI отклоняет пустой массив tools; без инструментов модель
                # не может получить данные, поэтому объяснять нечего.
                logger.error(
                    "MCP-сервер не предоставил инструменты; дашборд %s объяснить невозможно",
                    dashboard_id,
                )
                return {}

            messages = [
                {
                    "role": "system",
                    "content": SYSTEM_PROMPT.format(dashboard_id=dashboard_id),
                },
                {
                    "role": "user",
                    "content": f"Объясни цифры на графиках дашборда {dashboard_id}.",
                },
            ]

            for _ in range(MAX_TOOL_ITERATIONS):
                response = await client.chat.completions.create(
                    model=model,
                    messages=messages,
                    tools=openai_tools,
                    response_format={"type": "json_object"},
                )
                message = response.choices[0].message

                if not message.tool_calls:
                    try:
                        parsed = json.loads(message.content or "{}")
                    except json.JSONDecodeError:
                        logger.error(
                            "Модель вернула не-JSON контент: %r", message.content
                        )
                        return {}
                    return parsed.get("explanations", {})

                messages.append(message)
                for call in message.tool_calls:
                    arguments = json.loads(call.function.arguments or "{}")
                    try:
                        result = await session.call_tool(
                            call.function.name, arguments=arguments
                        )
                        text = _tool_result_to_text(result.content)
                    except Exception as ex:  # noqa: BLE001
                        logger.error("MCP-инструмент %s завершился ошибкой: %s", call.function.name, ex)
                        text = f"ошибка инструмента: {ex}"
                    messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": call.id,
                            "content": text[:MAX_TOOL_RESULT_CHARS],
                        }
                    )

            logger.warning(
                "Достигнут предел MAX_TOOL_ITERATIONS без финального ответа для дашборда %s",
                dashboard_id,
            )
            return {}


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/explain")
async def explain(req: ExplainRequest) -> dict:
    explanations = await _run(req.dashboard_id)
    return {"explanations": explanations}
