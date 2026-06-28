"""Retrieval + reranking кандидатов-источников для чат-агента.

Кандидаты (датасеты/дашборды) собираются в ``app.py`` через MCP-инструменты, а здесь
ранжируются по релевантности к вопросу. Основной путь — эмбеддинги
(``text-embedding-3-small``); при недоступности — текстовый фолбэк по подстрокам.
"""
import logging
import math
import os
from typing import Any

logger = logging.getLogger("ai-insights.retrieval")

EMBEDDING_MODEL = os.environ.get("OPENAI_EMBEDDING_MODEL", "text-embedding-3-small")

# Кеш эмбеддингов кандидатов: датасеты/дашборды меняются редко, поэтому не платим
# за их повторный эмбеддинг на каждый запрос (эмбеддим только новые + сам запрос).
_EMBED_CACHE_MAX = 512
_embed_cache: dict = {}


def candidate_text(c: dict) -> str:
    """Текстовое представление кандидата для эмбеддинга/поиска."""
    kind = c.get("type", "")
    name = c.get("name") or c.get("title") or ""
    desc = c.get("description") or ""
    schema = c.get("schema") or ""
    return f"{kind} {name} {schema} {desc}".strip()


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


def _fallback_rank(query: str, candidates: list[dict], top_k: int) -> list[dict]:
    """Грубое ранжирование по совпадению слов запроса с текстом кандидата."""
    tokens = [t for t in query.lower().split() if len(t) > 2]
    if not tokens:
        return candidates[:top_k]

    def score(c: dict) -> int:
        text = candidate_text(c).lower()
        return sum(text.count(t) for t in tokens)

    ranked = sorted(candidates, key=score, reverse=True)
    return ranked[:top_k]


async def rerank(
    client: Any, query: str, candidates: list[dict], top_k: int = 6
) -> list[dict]:
    """Возвращает top_k наиболее релевантных кандидатов к ``query``."""
    if not candidates:
        return []
    try:
        texts = [candidate_text(c) for c in candidates]
        # эмбеддим только НОВЫЕ тексты кандидатов; запрос — всегда свежий
        missing = [tx for tx in dict.fromkeys(texts) if tx not in _embed_cache]
        resp = await client.embeddings.create(
            model=EMBEDDING_MODEL, input=[query] + missing
        )
        vectors = [item.embedding for item in resp.data]
        query_vec = vectors[0]
        for text, vec in zip(missing, vectors[1:]):
            _embed_cache[text] = vec
        while len(_embed_cache) > _EMBED_CACHE_MAX:
            _embed_cache.pop(next(iter(_embed_cache)))
        scored = sorted(
            candidates,
            key=lambda c: _cosine(query_vec, _embed_cache[candidate_text(c)]),
            reverse=True,
        )
        return scored[:top_k]
    except Exception as ex:  # noqa: BLE001
        logger.warning("Эмбеддинг-реранк недоступен, фолбэк по подстрокам: %s", ex)
        return _fallback_rank(query, candidates, top_k)
