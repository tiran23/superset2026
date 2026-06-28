"""Тесты кеша ответов чата (core/cache.py)."""
from core import cache as cache_mod


def test_ttl_cache_lru_eviction():
    c = cache_mod.TTLCache(maxsize=2, ttl=100)
    c.set("a", 1)
    c.set("b", 2)
    c.set("c", 3)  # "a" вытесняется (LRU)
    assert c.get("a") is None
    assert c.get("b") == 2
    assert c.get("c") == 3


def test_ttl_cache_recency():
    c = cache_mod.TTLCache(maxsize=2, ttl=100)
    c.set("a", 1)
    c.set("b", 2)
    c.get("a")  # "a" становится самым свежим
    c.set("c", 3)  # "b" вытесняется
    assert c.get("b") is None
    assert c.get("a") == 1


def test_normalize_question_collapses_whitespace():
    assert cache_mod.normalize_question("  Привет  мир  ") == "0::привет мир"


def test_normalize_question_includes_dashboard_id():
    assert cache_mod.normalize_question("вопрос", 42) == "42::вопрос"
