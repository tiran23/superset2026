"""Сервис AI Insights (Python 3.11) — HTTP-слой.

Эндпоинты:
- ``POST /explain {dashboard_id}`` — объяснения по каждому графику ``{chart_id: text}``;
- ``POST /chat {message, dashboard_id?, history?}`` — чат-агент по данным БД
  (plan-and-execute + reranking + триаж + кеш, строгий grounding).

Бизнес-логика: features/chat.py, features/explain.py
Агентный цикл: agent/ (loop.py + mcp.py)
Общие утилиты: core/ (llm, cache, prompts, retrieval)
Авторизация: auth/ws_ticket.py
"""
import asyncio
import json
import logging
import os
from typing import Optional

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from pydantic import BaseModel
from starlette.status import WS_1008_POLICY_VIOLATION

from auth import ws_ticket
from features.chat import chat_agent
from features.explain import run as run_explain

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("ai-insights")

# Общий потолок времени на один запрос — зонтичная защита от любых зависаний
# (LLM, MCP-подпроцесс, сеть). Должен быть меньше таймаута Superset-прокси (120с).
PIPELINE_TIMEOUT = float(os.environ.get("AI_PIPELINE_TIMEOUT", "100"))

# Пустой или дефолтный WS-секрет делает тикеты подделываемыми (а MCP ходит под
# admin → утечка данных), поэтому вне dev сервис отказывается стартовать.
_WS_SECRET = os.environ.get("AI_INSIGHTS_WS_SECRET", "")
_DEV_SECRET_OK = os.environ.get("AI_INSIGHTS_ALLOW_DEV_SECRET", "").lower() == "true"
if not _WS_SECRET or _WS_SECRET == "dev-ai-insights-ws-secret":
    if _DEV_SECRET_OK:
        logger.warning("AI_INSIGHTS_WS_SECRET дефолтный — допустимо только в dev.")
    else:
        raise RuntimeError(
            "AI_INSIGHTS_WS_SECRET не задан или дефолтный. Задайте секрет "
            "или (только dev) AI_INSIGHTS_ALLOW_DEV_SECRET=true."
        )

app = FastAPI(title="Superset AI Insights")


class ExplainRequest(BaseModel):
    dashboard_id: int


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    message: str
    dashboard_id: Optional[int] = None
    history: list[ChatMessage] = []
    # готовые AI-объяснения графиков текущего дашборда (с фронта) как доп. контекст
    insights: Optional[list] = None
    # фактические данные графиков открытого дашборда (канал точных цифр с экрана)
    charts_data: Optional[list] = None


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/explain")
async def explain(req: ExplainRequest) -> dict:
    try:
        explanations = await asyncio.wait_for(
            run_explain(req.dashboard_id), timeout=PIPELINE_TIMEOUT
        )
    except asyncio.TimeoutError:
        logger.warning("Таймаут конвейера объяснений (dashboard=%s)", req.dashboard_id)
        explanations = {}
    return {"explanations": explanations}


@app.post("/chat")
async def chat(req: ChatRequest) -> dict:
    # ВНИМАНИЕ: REST-путь доверяет dashboard_id из запроса (в отличие от WS, где он
    # берётся из подписанного тикета). Эндпоинт рассчитан ТОЛЬКО на внутреннюю сеть
    # (Superset-прокси). Не выставлять наружу без проверки тикета — иначе можно
    # запросить чужой дашборд (MCP ходит под admin). См. техдолг RBAC (Q9).
    history = [{"role": m.role, "content": m.content} for m in req.history]
    try:
        return await asyncio.wait_for(
            chat_agent(
                req.message,
                req.dashboard_id,
                history,
                insights=req.insights,
                charts_data=req.charts_data,
            ),
            timeout=PIPELINE_TIMEOUT,
        )
    except asyncio.TimeoutError:
        logger.warning("Таймаут конвейера чата")
        return {
            "reply": "Не удалось ответить вовремя. Попробуйте переформулировать вопрос.",
            "references": [],
            "intent": "timeout",
            "cached": False,
        }


@app.websocket("/ws/explain")
async def ws_explain(websocket: WebSocket) -> None:
    """Стриминг готовности per-chart объяснений: total -> explanation* -> final."""
    ticket = websocket.query_params.get("ticket", "")
    payload = ws_ticket.verify(ticket, os.environ.get("AI_INSIGHTS_WS_SECRET", ""))
    if payload is None or payload.get("did") is None:
        await websocket.close(code=WS_1008_POLICY_VIOLATION)
        return
    await websocket.accept()
    try:

        async def emit(event: dict) -> None:
            await websocket.send_json(event)

        explanations = await asyncio.wait_for(
            run_explain(payload["did"], emit=emit), timeout=PIPELINE_TIMEOUT
        )
        await websocket.send_json({"type": "final", "explanations": explanations})
        await websocket.close()
    except WebSocketDisconnect:
        return
    except asyncio.TimeoutError:
        try:
            await websocket.send_json({"type": "error", "message": "Таймаут"})
            await websocket.close()
        except Exception:  # noqa: BLE001
            pass


@app.websocket("/ws/chat")
async def ws_chat(websocket: WebSocket) -> None:
    """Стриминг «процесса мышления» чат-агента.

    Авторизация — короткоживущий тикет от Superset (``?ticket=...``). После accept
    клиент шлёт один JSON ``{message, history?}`` (dashboard_id берётся из тикета,
    не доверяя клиенту), сервер транслирует события стадий/инструментов/токенов и
    завершает событием ``final``.
    """
    ticket = websocket.query_params.get("ticket", "")
    payload = ws_ticket.verify(ticket, os.environ.get("AI_INSIGHTS_WS_SECRET", ""))
    if payload is None:
        # стандартный WS close-код: отказ из-за нарушения политики (невалидный тикет)
        await websocket.close(code=WS_1008_POLICY_VIOLATION)
        return

    await websocket.accept()
    try:
        raw = await websocket.receive_text()
        data = json.loads(raw or "{}")
        message = (data.get("message") or "").strip()
        history = data.get("history") or []
        insights = data.get("insights") or None
        charts_data = data.get("charts_data") or None
        dashboard_id = payload.get("did")  # доверяем тикету, а не клиенту

        if not message:
            await websocket.send_json({"type": "error", "message": "Пустой запрос"})
            await websocket.close()
            return

        async def emit(event: dict) -> None:
            await websocket.send_json(event)

        result = await asyncio.wait_for(
            chat_agent(
                message,
                dashboard_id,
                history,
                emit=emit,
                insights=insights,
                charts_data=charts_data,
            ),
            timeout=PIPELINE_TIMEOUT,
        )
        await websocket.send_json({"type": "final", **result})
        await websocket.close()
    except WebSocketDisconnect:
        return
    except asyncio.TimeoutError:
        logger.warning("Таймаут WS-конвейера чата")
        try:
            await websocket.send_json(
                {"type": "error", "message": "Таймаут обработки запроса"}
            )
            await websocket.close()
        except Exception:  # noqa: BLE001
            pass
    except Exception as ex:  # noqa: BLE001
        logger.error("Ошибка WS-чата: %s", ex, exc_info=True)
        try:
            await websocket.send_json({"type": "error", "message": "Ошибка обработки запроса"})
            await websocket.close()
        except Exception:  # noqa: BLE001
            pass

