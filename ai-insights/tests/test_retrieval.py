"""Тесты retrieval/reranking (core/retrieval.py)."""
import asyncio
from types import SimpleNamespace

from core import retrieval as retr


def test_candidate_text_includes_type_and_name():
    text = retr.candidate_text(
        {"type": "dataset", "name": "Прибыль", "description": "прибыль и клиенты"}
    )
    assert "dataset" in text and "Прибыль" in text


def test_cosine_identical_vectors_is_one():
    assert abs(retr._cosine([1.0, 0.0], [1.0, 0.0]) - 1.0) < 1e-9


def test_cosine_orthogonal_vectors_is_zero():
    assert abs(retr._cosine([1.0, 0.0], [0.0, 1.0])) < 1e-9


def test_fallback_rank_orders_by_overlap():
    candidates = [
        {"type": "dataset", "name": "Прибыль", "description": "прибыль и клиенты"},
        {"type": "dataset", "name": "Погода", "description": "осадки"},
    ]
    ranked = retr._fallback_rank("прибыль", candidates, top_k=2)
    assert ranked[0]["name"] == "Прибыль"


def test_rerank_caches_candidate_embeddings():
    retr._embed_cache.clear()
    calls = []

    async def fake_create(model, input):
        calls.append(list(input))
        return SimpleNamespace(
            data=[SimpleNamespace(embedding=[float(len(x)) + 1.0, 1.0]) for x in input]
        )

    client = SimpleNamespace(embeddings=SimpleNamespace(create=fake_create))
    candidates = [
        {"type": "dataset", "name": "Прибыль", "description": "прибыль"},
        {"type": "dataset", "name": "Погода", "description": "осадки"},
    ]

    first = asyncio.run(retr.rerank(client, "прибыль", candidates, top_k=2))
    assert len(calls[0]) == 3  # query + 2 кандидата
    assert len(first) == 2

    second = asyncio.run(retr.rerank(client, "ещё прибыль", candidates, top_k=2))
    assert len(calls[1]) == 1  # кандидаты в кеше — только запрос
    assert len(second) == 2
