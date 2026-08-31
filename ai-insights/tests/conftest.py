"""Общие фикстуры и хелперы тестов сервиса AI Insights."""
import os
import sys
from types import SimpleNamespace

import pytest

# Добавляем корень сервиса в sys.path, чтобы пакеты agent/, core/, features/ и т.д.
# были видны из подпапки tests/ так же, как раньше из корня.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# тестовый WS-секрет: app.py при импорте требует непустой секрет вне dev
os.environ.setdefault("AI_INSIGHTS_WS_SECRET", "test-ws-secret")

from features.chat import _chat_cache  # noqa: E402 — после sys.path


class AsyncCM:
    """Async context manager для подмены stdio_client/ClientSession в тестах."""

    def __init__(self, value):
        self._value = value

    async def __aenter__(self):
        return self._value

    async def __aexit__(self, *exc):
        return False


class AsyncStream:
    """Async-итерируемый поток chunk'ов — имитация create(stream=True)."""

    def __init__(self, chunks):
        self._chunks = list(chunks)

    def __aiter__(self):
        self._iter = iter(self._chunks)
        return self

    async def __anext__(self):
        try:
            return next(self._iter)
        except StopIteration as exc:
            raise StopAsyncIteration from exc


def delta(content=None, tool_calls=None):
    """Один chunk стрима с полем delta (content и/или tool_calls)."""
    return SimpleNamespace(
        choices=[SimpleNamespace(delta=SimpleNamespace(content=content, tool_calls=tool_calls))]
    )


@pytest.fixture(autouse=True)
def _isolate_chat_cache():
    """Изолируем общий in-memory кеш чата между тестами."""
    _chat_cache._store.clear()
    yield
    _chat_cache._store.clear()
