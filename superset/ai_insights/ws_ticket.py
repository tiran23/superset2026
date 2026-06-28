"""Выпуск короткоживущего HMAC-тикета для WebSocket-стриминга чата.

Superset выпускает тикет под сессией пользователя; браузер открывает WS прямо к
сервису ai-insights, который проверяет тикет тем же секретом (AI_INSIGHTS_WS_SECRET).
Алгоритм должен совпадать с ``ai-insights/ws_ticket.py``.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time


def _b64encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def mint(secret: str, *, user_id, dashboard_id=None, ttl: int = 60) -> str:
    """Возвращает подписанный тикет ``<body>.<sig>`` со сроком жизни ``ttl`` секунд."""
    payload = {"uid": user_id, "did": dashboard_id, "exp": int(time.time()) + ttl}
    body = _b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = _b64encode(
        hmac.new(secret.encode("utf-8"), body.encode("utf-8"), hashlib.sha256).digest()
    )
    return f"{body}.{sig}"
