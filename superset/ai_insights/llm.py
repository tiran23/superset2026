from __future__ import annotations

import logging

import requests
from flask import current_app

from superset.ai_insights.ws_ticket import mint, ws_secret
from superset.utils.core import get_user_id

logger = logging.getLogger(__name__)


def _ticket_headers(dashboard_id: int | None) -> dict[str, str]:
    """Заголовок с подписанным тикетом для сервиса AI Insights.

    Порт сервиса открыт в локальную сеть (WS с телефона), поэтому телу запроса
    он не доверяет: и пользователя, и dashboard_id берёт из подписи — так же,
    как на WS-пути. Доступ к дашборду проверяет вызывающий API до выпуска тикета.
    """
    ticket = mint(ws_secret(), user_id=get_user_id(), dashboard_id=dashboard_id)
    return {"X-AI-Ticket": ticket}


def _raise_for_status(resp: requests.Response) -> None:
    """Проброс HTTP-ошибки сервиса с телом ответа в логе.

    Без тела причина отказа (истёкший тикет, отказ LLM, ошибка валидации) не
    видна ни в логах Superset, ни в ответе пользователю.
    """
    try:
        resp.raise_for_status()
    except requests.HTTPError:
        logger.error(
            "Сервис AI Insights ответил %s: %s", resp.status_code, resp.text[:300]
        )
        raise


def explain_dashboard(dashboard_id: int) -> dict:
    """Проксирует запрос во внешний сервис AI Insights (Python 3.11).

    MCP-клиент и оркестрация OpenAI живут в отдельном сервисе, чтобы образ
    Superset (Python 3.9) не требовал SDK mcp. Возвращает словарь
    ``{chart_id: объяснение}``.
    """
    base = current_app.config["AI_INSIGHTS_SERVICE_URL"].rstrip("/")
    resp = requests.post(
        f"{base}/explain",
        json={"dashboard_id": dashboard_id},
        headers=_ticket_headers(dashboard_id),
        timeout=120,
    )
    _raise_for_status(resp)
    return resp.json().get("explanations", {})


def chat(
    message: str,
    dashboard_id: int | None = None,
    history: list | None = None,
    insights: list | None = None,
    charts_data: list | None = None,
) -> dict:
    """Проксирует запрос чата во внешний сервис AI Insights.

    Возвращает словарь ``{reply, references, intent, cached, suggestions}`` от
    чат-агента (plan-and-execute + reranking + кеш). ``insights`` — готовые
    AI-объяснения графиков дашборда (доп. контекст). Оркестрация LLM — в сервисе.
    """
    base = current_app.config["AI_INSIGHTS_SERVICE_URL"].rstrip("/")
    resp = requests.post(
        f"{base}/chat",
        json={
            "message": message,
            "dashboard_id": dashboard_id,
            "history": history or [],
            "insights": insights or [],
            "charts_data": charts_data or [],
        },
        headers=_ticket_headers(dashboard_id),
        timeout=120,
    )
    _raise_for_status(resp)
    return resp.json()
