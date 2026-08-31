from __future__ import annotations

import logging

import requests
from flask import current_app

logger = logging.getLogger(__name__)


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
        timeout=120,
    )
    resp.raise_for_status()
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
        timeout=120,
    )
    resp.raise_for_status()
    return resp.json()
