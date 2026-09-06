# Licensed to the Apache Software Foundation (ASF) under one
# or more contributor license agreements.  See the NOTICE file
# distributed with this work for additional information
# regarding copyright ownership.  The ASF licenses this file
# to you under the Apache License, Version 2.0 (the
# "License"); you may not use this file except in compliance
# with the License.  You may obtain a copy of the License at
#
#   http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing,
# software distributed under the License is distributed on an
# "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
# KIND, either express or implied.  See the License for the
# specific language governing permissions and limitations
# under the License.
"""Unit-тесты HTTP-прокси AI Insights (без БД).

Запуск: ``pytest tests/unit_tests/ai_insights/llm_test.py``
"""
from unittest.mock import MagicMock

from flask import current_app
from pytest_mock import MockerFixture

from superset.ai_insights import llm
from tests.unit_tests.ai_insights.ws_ticket_test import _decode


def _mock_response(payload: dict) -> MagicMock:
    resp = MagicMock()
    resp.json.return_value = payload
    resp.raise_for_status.return_value = None
    return resp


def test_chat_posts_to_service_and_returns_json(mocker: MockerFixture) -> None:
    mocker.patch.dict(
        current_app.config,
        {
            "AI_INSIGHTS_SERVICE_URL": "http://svc:9000/",
            "AI_INSIGHTS_WS_SECRET": "unit-secret",
        },
    )
    answer = {
        "reply": "Прибыль на дашборде «Прибыль»",
        "references": [{"type": "dashboard", "slug": "profit"}],
        "intent": "data_question",
        "cached": False,
    }
    post = mocker.patch(
        "superset.ai_insights.llm.requests.post",
        return_value=_mock_response(answer),
    )

    result = llm.chat(
        message="где прибыль",
        dashboard_id=7,
        history=[{"role": "user", "content": "привет"}],
    )

    assert result == answer
    # верный URL (с обрезанным хвостовым слешем) и payload
    args, kwargs = post.call_args
    assert args[0] == "http://svc:9000/chat"
    assert kwargs["json"]["message"] == "где прибыль"
    assert kwargs["json"]["dashboard_id"] == 7
    assert kwargs["json"]["history"] == [{"role": "user", "content": "привет"}]


def test_chat_defaults_history_to_empty_list(mocker: MockerFixture) -> None:
    mocker.patch.dict(
        current_app.config,
        {
            "AI_INSIGHTS_SERVICE_URL": "http://svc:9000",
            "AI_INSIGHTS_WS_SECRET": "unit-secret",
        },
    )
    post = mocker.patch(
        "superset.ai_insights.llm.requests.post",
        return_value=_mock_response({"reply": "ok"}),
    )

    llm.chat(message="hi")

    _, kwargs = post.call_args
    assert kwargs["json"]["dashboard_id"] is None
    assert kwargs["json"]["history"] == []


def test_chat_sends_ticket_the_service_can_verify(mocker: MockerFixture) -> None:
    mocker.patch.dict(
        current_app.config,
        {
            "AI_INSIGHTS_SERVICE_URL": "http://svc:9000",
            "AI_INSIGHTS_WS_SECRET": "unit-secret",
        },
    )
    mocker.patch("superset.ai_insights.llm.get_user_id", return_value=42)
    post = mocker.patch(
        "superset.ai_insights.llm.requests.post",
        return_value=_mock_response({"reply": "ok"}),
    )

    llm.chat(message="hi", dashboard_id=7)

    _, kwargs = post.call_args
    payload = _decode(kwargs["headers"]["X-AI-Ticket"], "unit-secret")
    assert payload["uid"] == 42
    assert payload["did"] == 7  # сервис берёт дашборд отсюда, а не из тела


def test_explain_sends_ticket_with_dashboard(mocker: MockerFixture) -> None:
    mocker.patch.dict(
        current_app.config,
        {
            "AI_INSIGHTS_SERVICE_URL": "http://svc:9000",
            "AI_INSIGHTS_WS_SECRET": "unit-secret",
        },
    )
    mocker.patch("superset.ai_insights.llm.get_user_id", return_value=1)
    post = mocker.patch(
        "superset.ai_insights.llm.requests.post",
        return_value=_mock_response({"explanations": {}}),
    )

    llm.explain_dashboard(5)

    _, kwargs = post.call_args
    assert _decode(kwargs["headers"]["X-AI-Ticket"], "unit-secret")["did"] == 5


def test_chat_raises_on_http_error(mocker: MockerFixture) -> None:
    mocker.patch.dict(
        current_app.config,
        {
            "AI_INSIGHTS_SERVICE_URL": "http://svc:9000",
            "AI_INSIGHTS_WS_SECRET": "unit-secret",
        },
    )
    resp = MagicMock()
    resp.raise_for_status.side_effect = RuntimeError("boom")
    mocker.patch("superset.ai_insights.llm.requests.post", return_value=resp)

    try:
        llm.chat(message="hi")
        raised = False
    except RuntimeError:
        raised = True
    assert raised


def test_explain_dashboard_returns_explanations(mocker: MockerFixture) -> None:
    mocker.patch.dict(
        current_app.config,
        {
            "AI_INSIGHTS_SERVICE_URL": "http://svc:9000",
            "AI_INSIGHTS_WS_SECRET": "unit-secret",
        },
    )
    post = mocker.patch(
        "superset.ai_insights.llm.requests.post",
        return_value=_mock_response({"explanations": {"1": "рост 12%"}}),
    )

    result = llm.explain_dashboard(5)

    assert result == {"1": "рост 12%"}
    args, kwargs = post.call_args
    assert args[0] == "http://svc:9000/explain"
    assert kwargs["json"] == {"dashboard_id": 5}
