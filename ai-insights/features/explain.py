"""Объяснения цифр по графикам дашборда (эндпоинт /explain)."""
import json
import logging

from mcp import ClientSession
from mcp.client.stdio import stdio_client

import agent
import core.llm as llm
from core.prompts import EXPLAIN_SYSTEM_PROMPT

logger = logging.getLogger("ai-insights.explain")


async def run(dashboard_id: int) -> dict:
    """Возвращает объяснения по каждому графику дашборда ``{chart_id: текст}``."""
    client = llm.get_client()
    model = llm.explain_model()

    async with stdio_client(agent.server_params()) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            tools = (await session.list_tools()).tools
            openai_tools = agent.tools_to_openai(tools)
            if not openai_tools:
                logger.error(
                    "MCP-сервер не предоставил инструменты; дашборд %s не объяснить",
                    dashboard_id,
                )
                return {}

            messages = [
                {
                    "role": "system",
                    "content": EXPLAIN_SYSTEM_PROMPT.format(dashboard_id=dashboard_id),
                },
                {
                    "role": "user",
                    "content": f"Объясни цифры на графиках дашборда {dashboard_id}.",
                },
            ]

            content = await agent.run_tool_loop(
                client, model, session, messages, openai_tools, max_tokens=3000
            )

    if content is None:
        logger.warning(
            "Достигнут предел итераций без финального ответа для дашборда %s",
            dashboard_id,
        )
        return {}
    try:
        return json.loads(content or "{}").get("explanations", {})
    except json.JSONDecodeError:
        logger.error("Модель вернула не-JSON контент: %r", content)
        return {}
