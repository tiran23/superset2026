"""Проверка короткоживущего HMAC-тикета для WebSocket.

Тикет выпускает Superset (под сессией пользователя) и передаёт браузеру, который
открывает WS прямо к этому сервису. Формат: ``<body>.<sig>``, где body —
base64url(JSON payload), sig — base64url(HMAC-SHA256(secret, body)). Алгоритм должен
совпадать с ``superset/ai_insights/ws_ticket.py`` (общий секрет AI_INSIGHTS_WS_SECRET).
"""
import base64
import hashlib
import hmac
import json
import time
from typing import Optional


def _b64decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def verify(ticket: str, secret: str) -> Optional[dict]:
    """Возвращает payload тикета, если подпись валидна и срок не истёк, иначе None."""
    if not ticket or not secret:
        return None
    try:
        body_b64, sig_b64 = ticket.split(".", 1)
        expected = hmac.new(
            secret.encode("utf-8"), body_b64.encode("utf-8"), hashlib.sha256
        ).digest()
        if not hmac.compare_digest(_b64decode(sig_b64), expected):
            return None
        payload = json.loads(_b64decode(body_b64))
        # подписать можно любой JSON, а не только объект: список/строка ниже
        # уронили бы .get(), нечисловой exp — float()
        if not isinstance(payload, dict):
            return None
        if float(payload.get("exp", 0)) < time.time():
            return None
    except (TypeError, ValueError, json.JSONDecodeError):
        return None
    return payload
