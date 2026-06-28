"""LLM-клиент AI Insights: единый переиспользуемый OpenAI-клиент и выбор моделей.

Клиент создаётся один раз на процесс (он рассчитан на долгую жизнь и пул соединений),
а не на каждый запрос — иначе текут сокеты httpx. Выбор моделей собран здесь, чтобы
explain и chat резолвили имена единообразно.
"""
import os

import httpx
from openai import AsyncOpenAI

# таймаут одного обращения к LLM — чтобы зависший вызов не держал весь запрос/WS
REQUEST_TIMEOUT = float(os.environ.get("OPENAI_TIMEOUT", "60"))

_client: AsyncOpenAI | None = None


def get_client() -> AsyncOpenAI:
    """Возвращает единый AsyncOpenAI-клиент (ленивая инициализация)."""
    global _client  # noqa: PLW0603
    if _client is None:
        proxy_url = os.environ.get("SOCKS5_PROXY")
        http_client = (
            httpx.AsyncClient(proxy=proxy_url, timeout=REQUEST_TIMEOUT)
            if proxy_url
            else None
        )
        _client = AsyncOpenAI(
            api_key=os.environ.get("OPENAI_API_KEY", ""),
            base_url=os.environ.get("OPENAI_BASE_URL") or None,
            http_client=http_client,
            timeout=REQUEST_TIMEOUT,
        )
    return _client


def chat_model() -> str:
    """Модель для плана/синтеза чата."""
    return os.environ.get("OPENAI_CHAT_MODEL") or os.environ.get(
        "OPENAI_MODEL", "gpt-4o-mini"
    )


def triage_model() -> str:
    """Модель для дешёвого триажа/быстрых ответов (по умолчанию — чат-модель)."""
    return os.environ.get("OPENAI_TRIAGE_MODEL") or chat_model()


def explain_model() -> str:
    """Модель для объяснений по графикам."""
    return os.environ.get("OPENAI_MODEL", "gpt-4o-mini")
