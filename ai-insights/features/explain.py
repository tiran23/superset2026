"""Объяснения цифр по графикам дашборда (эндпоинт /explain)."""
import asyncio
import json
import logging
import os

from mcp import ClientSession
from mcp.client.stdio import stdio_client

import agent
import core.llm as llm
from core.prompts import EXPLAIN_CHART_PROMPT

logger = logging.getLogger("ai-insights.explain")

CONCURRENCY = int(os.environ.get("AI_EXPLAIN_CONCURRENCY", "4"))
PER_CHART_TIMEOUT = float(os.environ.get("AI_EXPLAIN_CHART_TIMEOUT", "35"))


async def run(dashboard_id: int, emit=None, out: dict | None = None) -> dict:
    """Объяснения по каждому графику: параллельно, по одному LLM-вызову на
    график (без tool-loop — данные тянем сами через get_chart_data).

    ``emit`` — необязательный async-колбэк прогресса: ``total`` в начале и
    ``explanation`` по мере готовности каждого графика.
    ``out`` — накопитель вызывающего: заполняется по мере готовности графиков,
    поэтому при обрыве по таймауту готовая часть остаётся у вызывающего.
    """
    client = llm.get_client()
    model = llm.explain_model()
    explanations: dict = {} if out is None else out

    async with stdio_client(agent.server_params()) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            overview = await session.call_tool(
                "get_dashboard", arguments={"dashboard_id": dashboard_id}
            )
            data = json.loads(agent.tool_result_to_text(overview.content) or "{}")
            charts = [c for c in data.get("charts") or [] if c.get("id") is not None]
            if emit is not None:
                await emit({"type": "total", "count": len(charts)})
            sem = asyncio.Semaphore(CONCURRENCY)

            async def one(chart):
                async with sem:
                    cid = chart["id"]
                    try:
                        raw = await session.call_tool(
                            "get_chart_data", arguments={"chart_id": cid}
                        )
                        rows_text = agent.tool_result_to_text(raw.content)
                        resp = await asyncio.wait_for(
                            client.chat.completions.create(
                                model=model,
                                messages=[
                                    {
                                        "role": "system",
                                        "content": EXPLAIN_CHART_PROMPT,
                                    },
                                    {
                                        "role": "user",
                                        "content": (
                                            f"График «{chart.get('slice_name') or cid}» "
                                            f"(тип {chart.get('viz_type')}).\n"
                                            f"Данные:\n{rows_text[:6000]}"
                                        ),
                                    },
                                ],
                                max_tokens=350,
                            ),
                            timeout=PER_CHART_TIMEOUT,
                        )
                        text = (resp.choices[0].message.content or "").strip()
                        if text:
                            explanations[str(cid)] = text
                            # отправка внутри try: оборванный WS не должен ронять
                            # gather и обнулять объяснения остальных графиков
                            if emit is not None:
                                await emit(
                                    {"type": "explanation", "chart_id": cid, "text": text}
                                )
                    except Exception as ex:  # noqa: BLE001
                        logger.warning("Объяснение графика %s не удалось: %s", cid, ex)

            await asyncio.gather(*(one(c) for c in charts))
    return explanations
