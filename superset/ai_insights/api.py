import logging
from http import HTTPStatus

import requests
from flask import current_app, g, request, Response
from flask_appbuilder.api import expose, protect, safe
from marshmallow import ValidationError

from superset import is_feature_enabled
from superset.ai_insights.llm import chat as chat_service, explain_dashboard
from superset.ai_insights.schemas import (
    ChatRequestSchema,
    ChatResponseSchema,
    ChatTicketRequestSchema,
    ChatTicketResponseSchema,
    ExplainRequestSchema,
    ExplainResponseSchema,
)
from superset.ai_insights.ws_ticket import (
    mint as mint_ws_ticket,
    ws_secret,
    WS_SECRET_MISSING,
    WsSecretMissingError,
)
from superset.commands.dashboard.exceptions import (
    DashboardAccessDeniedError,
    DashboardNotFoundError,
)
from superset.constants import MODEL_API_RW_METHOD_PERMISSION_MAP
from superset.daos.dashboard import DashboardDAO
from superset.extensions import event_logger
from superset.views.base_api import BaseSupersetApi, requires_json, statsd_metrics

logger = logging.getLogger(__name__)

DASHBOARD_ACCESS_DENIED = "Доступ к дашборду запрещён"


def _raise_for_dashboard_access(dashboard_id):
    """HTTP-статус отказа, если пользователю недоступен дашборд (иначе служебная
    учётка сервиса читала бы чужие данные по любому id); None — доступ есть.

    ``get_by_id_or_slug`` сам применяет DashboardAccessFilter и вызывает
    ``raise_for_access()``, то есть закрывает и RBAC-фильтр, и базовую проверку.
    """
    if dashboard_id is None:
        return None
    try:
        DashboardDAO.get_by_id_or_slug(str(dashboard_id))
    except DashboardNotFoundError:
        return HTTPStatus.NOT_FOUND
    except DashboardAccessDeniedError:
        return HTTPStatus.FORBIDDEN
    return None


class AiInsightsRestApi(BaseSupersetApi):
    method_permission_name = MODEL_API_RW_METHOD_PERMISSION_MAP
    allow_browser_login = True
    class_permission_name = "AiInsights"
    resource_name = "ai_insights"
    openapi_spec_tag = "AI Insights"
    openapi_spec_component_schemas = (
        ExplainRequestSchema,
        ExplainResponseSchema,
        ChatRequestSchema,
        ChatResponseSchema,
        ChatTicketRequestSchema,
        ChatTicketResponseSchema,
    )

    def __init__(self, *args, **kwargs):
        BaseSupersetApi.__init__(self, *args, **kwargs)
        self.request_schema = ExplainRequestSchema()
        self.response_schema = ExplainResponseSchema()
        self.chat_request_schema = ChatRequestSchema()
        self.chat_response_schema = ChatResponseSchema()
        self.ticket_request_schema = ChatTicketRequestSchema()
        self.ticket_response_schema = ChatTicketResponseSchema()

    @expose("/explain", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.explain",
        log_to_statsd=True,
    )
    def explain(self) -> Response:
        """Объяснение цифр графиков дашборда через ИИ (MCP + LLM)
        ---
        post:
          summary: Вернуть объяснения по каждому графику дашборда
          description: "Отправляет запрос через MCP к LLM и возвращает объяснение
            цифр на каждом графике дашборда на понятном языке.<br/><br/>
            <b>Обязательные поля:</b><br/>- dashboard_id (integer) - ID дашборда"
          security:
            - jwt: []
          requestBody:
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/ExplainRequestSchema'
                example:
                  dashboard_id: 1
          responses:
            200:
              description: Успешно
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/ExplainResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        if not is_feature_enabled("AI_INSIGHTS"):
            logger.warning("AI Insights вызван при отключённом feature flag")
            return self.response(
                HTTPStatus.FORBIDDEN, message="Функция AI Insights отключена"
            )

        try:
            data = self.request_schema.load(request.json)
            denied = _raise_for_dashboard_access(data["dashboard_id"])
            if denied is not None:
                return self.response(denied, message=DASHBOARD_ACCESS_DENIED)
            explanations = explain_dashboard(data["dashboard_id"])
            result = self.response_schema.dump({"explanations": explanations})
            return self.response(HTTPStatus.OK, result=result)

        except ValidationError as ex:
            logger.error("Ошибка валидации в explain: %s", ex.normalized_messages())
            return self.response(
                HTTPStatus.UNPROCESSABLE_ENTITY, message=ex.normalized_messages()
            )

        except WsSecretMissingError:
            logger.error(WS_SECRET_MISSING)
            return self.response(
                HTTPStatus.INTERNAL_SERVER_ERROR, message=WS_SECRET_MISSING
            )

        except requests.ConnectionError as ex:
            logger.error("Сервис AI Insights недоступен: %s", ex)
            return self.response(HTTPStatus.BAD_GATEWAY, message="Сервис ИИ недоступен")

        except requests.Timeout as ex:
            logger.error("Сервис AI Insights не ответил вовремя: %s", ex)
            return self.response(
                HTTPStatus.GATEWAY_TIMEOUT, message="Сервис ИИ не ответил вовремя"
            )

        except Exception as ex:  # noqa: BLE001
            logger.error("Ошибка генерации объяснения ИИ: %s", ex, exc_info=True)
            return self.response(
                HTTPStatus.INTERNAL_SERVER_ERROR,
                message="Ошибка генерации объяснения ИИ",
            )

    @expose("/chat", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.chat",
        log_to_statsd=True,
    )
    def chat(self) -> Response:
        """Чат с ИИ по данным дашборда и всей БД (plan-and-execute + reranking)
        ---
        post:
          summary: Ответить на свободный вопрос пользователя по данным
          description: "Отправляет вопрос во внешний сервис AI Insights, где
            чат-агент через MCP-инструменты собирает информацию (датасеты,
            дашборды, семантические витрины) и отвечает, опираясь только на данные.
            <br/><br/><b>Обязательные поля:</b><br/>- message (string) - вопрос"
          security:
            - jwt: []
          requestBody:
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/ChatRequestSchema'
                example:
                  message: "Где найти данные по прибыли?"
                  dashboard_id: 1
          responses:
            200:
              description: Успешно
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/ChatResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        if not is_feature_enabled("AI_INSIGHTS"):
            logger.warning("AI Insights chat вызван при отключённом feature flag")
            return self.response(
                HTTPStatus.FORBIDDEN, message="Функция AI Insights отключена"
            )

        try:
            data = self.chat_request_schema.load(request.json)
            denied = _raise_for_dashboard_access(data.get("dashboard_id"))
            if denied is not None:
                return self.response(denied, message=DASHBOARD_ACCESS_DENIED)
            answer = chat_service(
                message=data["message"],
                dashboard_id=data.get("dashboard_id"),
                history=data.get("history"),
                insights=data.get("insights"),
                charts_data=data.get("charts_data"),
            )
            result = self.chat_response_schema.dump(answer)
            return self.response(HTTPStatus.OK, result=result)

        except ValidationError as ex:
            logger.error("Ошибка валидации в chat: %s", ex.normalized_messages())
            return self.response(
                HTTPStatus.UNPROCESSABLE_ENTITY, message=ex.normalized_messages()
            )

        except WsSecretMissingError:
            logger.error(WS_SECRET_MISSING)
            return self.response(
                HTTPStatus.INTERNAL_SERVER_ERROR, message=WS_SECRET_MISSING
            )

        except requests.ConnectionError as ex:
            logger.error("Сервис AI Insights недоступен: %s", ex)
            return self.response(HTTPStatus.BAD_GATEWAY, message="Сервис ИИ недоступен")

        except requests.Timeout as ex:
            logger.error("Сервис AI Insights не ответил вовремя: %s", ex)
            return self.response(
                HTTPStatus.GATEWAY_TIMEOUT, message="Сервис ИИ не ответил вовремя"
            )

        except Exception as ex:  # noqa: BLE001
            logger.error("Ошибка чата ИИ: %s", ex, exc_info=True)
            return self.response(
                HTTPStatus.INTERNAL_SERVER_ERROR, message="Ошибка чата ИИ"
            )

    @expose("/chat/ticket", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.chat_ticket",
        log_to_statsd=True,
    )
    def chat_ticket(self) -> Response:
        """Выдать короткоживущий тикет для WebSocket-стриминга чата
        ---
        post:
          summary: Тикет авторизации для WebSocket стриминга «мышления» чата
          description: "Под сессией пользователя выпускает подписанный короткоживущий
            тикет и адрес WebSocket. Браузер открывает WS прямо к сервису ai-insights
            и передаёт тикет в query-параметре."
          security:
            - jwt: []
          requestBody:
            required: false
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/ChatTicketRequestSchema'
                example:
                  dashboard_id: 1
          responses:
            200:
              description: Успешно
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/ChatTicketResponseSchema'
            403:
              $ref: '#/components/responses/403'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        if not is_feature_enabled("AI_INSIGHTS"):
            return self.response(
                HTTPStatus.FORBIDDEN, message="Функция AI Insights отключена"
            )

        try:
            # тело необязательное: request.json на пустом теле бросает BadRequest
            data = self.ticket_request_schema.load(request.get_json(silent=True) or {})
            denied = _raise_for_dashboard_access(data.get("dashboard_id"))
            if denied is not None:
                return self.response(denied, message=DASHBOARD_ACCESS_DENIED)
            ticket = mint_ws_ticket(
                ws_secret(),
                user_id=getattr(g.user, "id", None),
                dashboard_id=data.get("dashboard_id"),
            )
            ws_base = (current_app.config.get("AI_INSIGHTS_WS_URL") or "").rstrip("/")
            result = self.ticket_response_schema.dump(
                {"ticket": ticket, "ws_url": f"{ws_base}/ws/chat"}
            )
            return self.response(HTTPStatus.OK, result=result)

        except ValidationError as ex:
            return self.response(
                HTTPStatus.UNPROCESSABLE_ENTITY, message=ex.normalized_messages()
            )

        except WsSecretMissingError:
            logger.error(WS_SECRET_MISSING)
            return self.response(
                HTTPStatus.INTERNAL_SERVER_ERROR, message=WS_SECRET_MISSING
            )

        except Exception as ex:  # noqa: BLE001
            logger.error("Ошибка выдачи WS-тикета: %s", ex, exc_info=True)
            return self.response(
                HTTPStatus.INTERNAL_SERVER_ERROR, message="Ошибка выдачи тикета"
            )
