"""Тесты эндпоинтов сервиса: REST (/chat, /explain) и WebSocket-стриминг."""
import asyncio
import importlib
import os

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


def test_chat_rejects_request_without_ticket():
    client = TestClient(app.app)
    assert client.post("/chat", json={"message": "привет"}).status_code == 401


def test_explain_rejects_request_without_ticket():
    client = TestClient(app.app)
    assert client.post("/explain", json={"dashboard_id": 5}).status_code == 401


def test_chat_takes_dashboard_id_from_ticket_not_body(monkeypatch):
    monkeypatch.setattr(ws_ticket, "verify", lambda t, s: {"uid": 1, "did": 5})
    seen = {}

    async def fake_chat_agent(
        message, dashboard_id, history, emit=None, insights=None, charts_data=None
    ):
        seen["dashboard_id"] = dashboard_id
        return {"reply": "ok", "references": [], "intent": "smalltalk", "cached": False}

    monkeypatch.setattr(app, "chat_agent", fake_chat_agent)
    client = TestClient(app.app)
    resp = client.post(
        "/chat",
        json={"message": "привет", "dashboard_id": 999},
        headers={"X-AI-Ticket": "ok"},
    )

    assert resp.status_code == 200
    assert resp.json()["reply"] == "ok"
    assert seen["dashboard_id"] == 5  # из тикета, а не из тела запроса


def test_explain_takes_dashboard_id_from_ticket(monkeypatch):
    monkeypatch.setattr(ws_ticket, "verify", lambda t, s: {"uid": 1, "did": 7})
    seen = {}

    async def fake_run(dashboard_id, emit=None, out=None):
        seen["dashboard_id"] = dashboard_id
        return {"5": "объяснение"}

    monkeypatch.setattr(app, "run_explain", fake_run)
    client = TestClient(app.app)
    resp = client.post(
        "/explain", json={"dashboard_id": 999}, headers={"X-AI-Ticket": "ok"}
    )

    assert resp.status_code == 200
    assert seen["dashboard_id"] == 7
    assert resp.json()["explanations"] == {"5": "объяснение"}


def test_explain_rejects_ticket_without_dashboard(monkeypatch):
    monkeypatch.setattr(ws_ticket, "verify", lambda t, s: {"uid": 1, "did": None})
    client = TestClient(app.app)
    assert (
        client.post("/explain", json={}, headers={"X-AI-Ticket": "ok"}).status_code
        == 401
    )


def test_explain_returns_partial_explanations_on_timeout(monkeypatch):
    # успевшее посчитаться объяснение ценнее пустого ответа
    monkeypatch.setattr(ws_ticket, "verify", lambda t, s: {"uid": 1, "did": 7})
    monkeypatch.setattr(app, "PIPELINE_TIMEOUT", 0.05)

    async def fake_run(dashboard_id, emit=None, out=None):
        out["11"] = "готовое объяснение"
        await asyncio.sleep(1)
        out["12"] = "не успело"
        return out

    monkeypatch.setattr(app, "run_explain", fake_run)
    client = TestClient(app.app)
    resp = client.post("/explain", json={}, headers={"X-AI-Ticket": "ok"})

    assert resp.status_code == 200
    assert resp.json()["explanations"] == {"11": "готовое объяснение"}


def test_ws_chat_closes_when_first_message_never_arrives(monkeypatch):
    # порт открыт в локальную сеть: молчащий клиент не должен держать соединение
    monkeypatch.setattr(ws_ticket, "verify", lambda t, s: {"uid": 1, "did": 5})
    monkeypatch.setattr(app, "WS_FIRST_MESSAGE_TIMEOUT", 0.05)
    client = TestClient(app.app)
    with client.websocket_connect("/ws/chat?ticket=ok") as ws:
        ev = ws.receive_json()
    assert ev["type"] == "error"


def test_ws_chat_streams_events(monkeypatch):
    monkeypatch.setattr(ws_ticket, "verify", lambda t, s: {"uid": 1, "did": 5})

    async def fake_chat_agent(
        message, dashboard_id, history, emit=None, insights=None, charts_data=None
    ):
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


def test_ws_explain_streams_explanations(monkeypatch):
    monkeypatch.setattr(ws_ticket, "verify", lambda t, s: {"uid": 1, "did": 7})

    async def fake_run(dashboard_id, emit=None):
        assert dashboard_id == 7
        await emit({"type": "total", "count": 1})
        await emit({"type": "explanation", "chart_id": 5, "text": "объяснение"})
        return {"5": "объяснение"}

    monkeypatch.setattr(app, "run_explain", fake_run)
    client = TestClient(app.app)
    with client.websocket_connect("/ws/explain?ticket=ok") as ws:
        assert ws.receive_json() == {"type": "total", "count": 1}
        assert ws.receive_json()["type"] == "explanation"
        final = ws.receive_json()
        assert final["type"] == "final"
        assert final["explanations"] == {"5": "объяснение"}


def test_ws_explain_rejects_ticket_without_dashboard(monkeypatch):
    # тикет без did (dashboard_id) для explain бесполезен — соединение закрывается
    monkeypatch.setattr(ws_ticket, "verify", lambda t, s: {"uid": 1, "did": None})
    client = TestClient(app.app)
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws/explain?ticket=ok"):
            pass


def _reload_app_with(**env):
    """Перезагружает app.py с подменённым окружением; env восстанавливается."""
    saved = {k: os.environ.get(k) for k in env}
    try:
        for key, value in env.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        importlib.reload(app)
    finally:
        for key, value in saved.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        # модуль обязан остаться рабочим для остальных тестов
        importlib.reload(app)


def test_app_refuses_default_ws_secret_outside_dev():
    with pytest.raises(RuntimeError, match="AI_INSIGHTS_WS_SECRET"):
        _reload_app_with(AI_INSIGHTS_WS_SECRET="", AI_INSIGHTS_ALLOW_DEV_SECRET=None)


def test_app_allows_default_ws_secret_in_dev():
    _reload_app_with(
        AI_INSIGHTS_WS_SECRET="dev-ai-insights-ws-secret",
        AI_INSIGHTS_ALLOW_DEV_SECRET="true",
    )
