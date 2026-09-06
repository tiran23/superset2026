"""Тесты проверки WS-тикета (auth/ws_ticket.py)."""
import base64
import hashlib
import hmac
import json
import time

from auth import ws_ticket


def _mint(secret: str, payload: dict) -> str:
    """Локальная реализация выпуска тикета (зеркало Superset-стороны)."""
    body = base64.urlsafe_b64encode(json.dumps(payload).encode()).rstrip(b"=").decode()
    sig = base64.urlsafe_b64encode(
        hmac.new(secret.encode(), body.encode(), hashlib.sha256).digest()
    ).rstrip(b"=").decode()
    return f"{body}.{sig}"


def test_verify_accepts_valid_ticket():
    ticket = _mint("s3cret", {"uid": 1, "did": 5, "exp": time.time() + 60})
    payload = ws_ticket.verify(ticket, "s3cret")
    assert payload["uid"] == 1 and payload["did"] == 5


def test_verify_rejects_wrong_secret():
    ticket = _mint("s3cret", {"uid": 1, "exp": time.time() + 60})
    assert ws_ticket.verify(ticket, "other-secret") is None


def test_verify_rejects_expired():
    ticket = _mint("s3cret", {"uid": 1, "exp": time.time() - 1})
    assert ws_ticket.verify(ticket, "s3cret") is None


def test_verify_rejects_tampered_body():
    ticket = _mint("s3cret", {"uid": 1, "exp": time.time() + 60})
    body, sig = ticket.split(".")
    tampered = ("X" + body[1:]) + "." + sig
    assert ws_ticket.verify(tampered, "s3cret") is None


def test_verify_rejects_signed_non_object_payload():
    # подписать можно любой JSON: список вместо объекта не должен ронять проверку
    assert ws_ticket.verify(_mint("s3cret", [1, 2]), "s3cret") is None


def test_verify_rejects_non_numeric_exp():
    assert ws_ticket.verify(_mint("s3cret", {"uid": 1, "exp": "скоро"}), "s3cret") is None


def test_verify_handles_garbage_and_empty():
    assert ws_ticket.verify("garbage", "s3cret") is None
    assert ws_ticket.verify("", "s3cret") is None
    assert ws_ticket.verify("a.b", "") is None
