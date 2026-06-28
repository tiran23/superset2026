"""Простой in-memory TTL+LRU кеш ответов чата.

Для MVP достаточно процессного кеша (сервис однопроцессный). Прод-вариант —
заменить на Redis с тем же интерфейсом ``get``/``set``.
"""
import collections
import re
import time
from typing import Any, Optional


def normalize_question(message: str, dashboard_id: Optional[int] = None) -> str:
    """Нормализует вопрос для ключа кеша: lower + схлопывание пробелов + dashboard_id."""
    text = re.sub(r"\s+", " ", (message or "").strip().lower())
    return f"{dashboard_id or 0}::{text}"


class TTLCache:
    """Потокобезопасности не требуется (asyncio, один event loop)."""

    def __init__(self, maxsize: int = 256, ttl: int = 3600) -> None:
        self.maxsize = maxsize
        self.ttl = ttl
        self._store: "collections.OrderedDict[str, tuple[float, Any]]" = (
            collections.OrderedDict()
        )

    def get(self, key: str) -> Optional[Any]:
        entry = self._store.get(key)
        if entry is None:
            return None
        expires_at, value = entry
        if expires_at < time.monotonic():
            self._store.pop(key, None)
            return None
        self._store.move_to_end(key)
        return value

    def set(self, key: str, value: Any) -> None:
        self._store[key] = (time.monotonic() + self.ttl, value)
        self._store.move_to_end(key)
        while len(self._store) > self.maxsize:
            self._store.popitem(last=False)
