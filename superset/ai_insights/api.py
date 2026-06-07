import logging

from flask import request, Response
from flask_appbuilder.api import expose, protect, safe
from marshmallow import ValidationError

from superset import is_feature_enabled
from superset.ai_insights.llm import explain_dashboard
from superset.ai_insights.schemas import ExplainRequestSchema, ExplainResponseSchema
from superset.constants import MODEL_API_RW_METHOD_PERMISSION_MAP
from superset.extensions import event_logger
from superset.views.base_api import BaseSupersetApi, requires_json, statsd_metrics

logger = logging.getLogger(__name__)


class AiInsightsRestApi(BaseSupersetApi):
    method_permission_name = MODEL_API_RW_METHOD_PERMISSION_MAP
    allow_browser_login = True
    class_permission_name = "AiInsights"
    resource_name = "ai_insights"
    openapi_spec_tag = "AI Insights"
    openapi_spec_component_schemas = (
        ExplainRequestSchema,
        ExplainResponseSchema,
    )

    def __init__(self, *args, **kwargs):
        BaseSupersetApi.__init__(self, *args, **kwargs)
        self.request_schema = ExplainRequestSchema()
        self.response_schema = ExplainResponseSchema()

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
        logger.warning(
            "AI Insights explain вызван — флаг AI_INSIGHTS=%s",
            is_feature_enabled("AI_INSIGHTS"),
        )
        if not is_feature_enabled("AI_INSIGHTS"):
            logger.warning("AI Insights вызван при отключённом feature flag")
            return self.response(403, message="Функция AI Insights отключена")

        try:
            data = self.request_schema.load(request.json)
            explanations = explain_dashboard(data["dashboard_id"])
            result = self.response_schema.dump({"explanations": explanations})
            return self.response(200, result=result)

        except ValidationError as ex:
            logger.error("Ошибка валидации в explain: %s", ex.normalized_messages())
            return self.response(422, message=ex.normalized_messages())

        except Exception as ex:  # noqa: BLE001
            logger.error("Ошибка генерации объяснения ИИ: %s", ex, exc_info=True)
            return self.response(500, message="Ошибка генерации объяснения ИИ")
