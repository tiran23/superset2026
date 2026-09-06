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
"""Интеграционные тесты эндпоинта чата AI Insights.

Требуют тестовое окружение Superset (БД + приложение):
    pytest tests/integration_tests/ai_insights/api_tests.py
"""
from unittest.mock import patch

from tests.integration_tests.base_tests import SupersetTestCase
from tests.integration_tests.conftest import with_config, with_feature_flags

CHAT_URI = "/api/v1/ai_insights/chat"


class TestAiInsightsChatApi(SupersetTestCase):
    @with_feature_flags(AI_INSIGHTS=False)
    def test_chat_disabled_returns_403(self):
        """При выключенном флаге AI_INSIGHTS эндпоинт недоступен."""
        self.login(username="admin")
        rv = self.client.post(CHAT_URI, json={"message": "привет"})
        assert rv.status_code == 403

    @with_feature_flags(AI_INSIGHTS=True)
    def test_chat_missing_message_returns_422(self):
        """Без обязательного поля message — ошибка валидации."""
        self.login(username="admin")
        rv = self.client.post(CHAT_URI, json={})
        assert rv.status_code == 422

    @with_feature_flags(AI_INSIGHTS=True)
    @patch("superset.ai_insights.api.chat_service")
    def test_chat_success_returns_reply_and_references(self, mock_chat):
        """Успешный ответ проксируется и сериализуется схемой ответа."""
        mock_chat.return_value = {
            "reply": "Данные по прибыли — на дашборде «Прибыль».",
            "references": [
                {"type": "dashboard", "title": "Прибыль", "slug": "profit"}
            ],
            "intent": "data_question",
            "cached": False,
        }
        self.login(username="admin")
        rv = self.client.post(
            CHAT_URI, json={"message": "где найти прибыль", "dashboard_id": 1}
        )
        assert rv.status_code == 200
        result = rv.json["result"]
        assert result["reply"].startswith("Данные по прибыли")
        assert result["references"][0]["slug"] == "profit"
        assert result["intent"] == "data_question"
        mock_chat.assert_called_once()
        # message и dashboard_id должны дойти до сервиса
        _, kwargs = mock_chat.call_args
        assert kwargs.get("message") == "где найти прибыль"
        assert kwargs.get("dashboard_id") == 1

    @with_feature_flags(AI_INSIGHTS=True)
    @with_config({"AI_INSIGHTS_WS_SECRET": "integration-secret"})
    def test_chat_ticket_returns_ticket_and_ws_url(self):
        """Эндпоинт тикета отдаёт подписанный тикет и адрес WebSocket."""
        self.login(username="admin")
        rv = self.client.post(CHAT_URI + "/ticket", json={"dashboard_id": 1})
        assert rv.status_code == 200
        result = rv.json["result"]
        assert result["ticket"] and "." in result["ticket"]
        assert result["ws_url"].endswith("/ws/chat")

    @with_feature_flags(AI_INSIGHTS=True)
    @with_config({"AI_INSIGHTS_WS_SECRET": ""})
    def test_chat_ticket_without_secret_returns_500(self):
        """Без секрета тикет подделывается кем угодно — это ошибка конфигурации."""
        self.login(username="admin")
        rv = self.client.post(CHAT_URI + "/ticket", json={"dashboard_id": 1})
        assert rv.status_code == 500

    @with_feature_flags(AI_INSIGHTS=False)
    def test_chat_ticket_disabled_returns_403(self):
        self.login(username="admin")
        rv = self.client.post(CHAT_URI + "/ticket", json={})
        assert rv.status_code == 403
