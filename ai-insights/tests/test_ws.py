"""Тесты WebSocket-эндпоинта стриминга (app.ws_chat)."""
import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

import app
from auth import ws_ticket


def _drain_until_final(ws):
    events = []
    while True:
        ev = ws.receive_json()
        events.append(ev)
        if ev.get("type") == "final":
            break
    return events


def test_ws_chat_streams_events(monkeypatch):
    monkeypatch.setattr(ws_ticket, "verify", lambda t, s: {"uid": 1, "did": 5})

    async def fake_chat_agent(message, dashboard_id, history, emit=None, insights=None):
        assert dashboard_id == 5
        await emit({"type": "stage", "stage": "triage", "label": "Анализирую запрос"})
        await emit({"type": "tool", "name": "list_datasets"})
        await emit({"type": "token", "text": "привет "})
        return {"reply": "привет", "references": [], "intent": "smalltalk", "cached": False}

    monkeypatch.setattr(app, "chat_agent", fake_chat_agent)

    client = TestClient(app.app)
    with client.websocket_connect("/ws/chat?ticket=ok") as ws:
        ws.send_text('{"message": "привет", "history": []}')
        events = _drain_until_final(ws)

    types = [e["type"] for e in events]
    assert "stage" in types and "tool" in types and "token" in types
    assert events[-1]["type"] == "final"
    assert events[-1]["reply"] == "привет"


def test_ws_chat_rejects_bad_ticket(monkeypatch):
    monkeypatch.setattr(ws_ticket, "verify", lambda t, s: None)
    client = TestClient(app.app)
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws/chat?ticket=bad"):
            pass


def test_ws_chat_rejects_empty_message(monkeypatch):
    monkeypatch.setattr(ws_ticket, "verify", lambda t, s: {"uid": 1, "did": None})
    client = TestClient(app.app)
    with client.websocket_connect("/ws/chat?ticket=ok") as ws:
        ws.send_text('{"message": "   "}')
        ev = ws.receive_json()
    assert ev["type"] == "error"
