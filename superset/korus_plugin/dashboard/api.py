from __future__ import annotations

import json
import logging
import os

import requests
from flask import g, request, Response
from flask_appbuilder.api import expose, protect
from superset import app, event_logger, security_manager
from superset.common.chart_data import ChartDataResultFormat
from superset.connectors.sqla.models import SqlaTable
from superset.constants import SELECTOR_DATASOURCES
from superset.extensions import db
from superset.views.base import generate_download_headers, XlsxResponse
from superset.views.base_api import BaseSupersetApi, statsd_metrics
from superset.korus_plugin.dashboard.schemas import DashboardClientDataRequestSchema
from superset.korus_plugin.excel.sheet_builder import build_export_sheet
from superset.korus_plugin.excel.enums import ExcelExportDictKey
from superset.korus_plugin.excel.writer import multi_df_to_excel as korus_multi_df_to_excel
from superset.korus_plugin.excel.dispatcher import parse_client_data
from superset.korus_plugin.korus_ai_export import build_dashboard_ai_export
from superset.korus_plugin.korus_ai_hierarchy import load_parent_maps
import copy

logger = logging.getLogger(__name__)

# Гейтвей AI-анализа в Yandex Cloud: адрес и ключ приезжают из Vault,
AI_GATEWAY_HOST = os.environ.get("AI_GATEWAY_URL", "").rstrip("/")
AI_GATEWAY_PATH = "/v1/dashboard-analyses"
AI_GATEWAY_URL = f"{AI_GATEWAY_HOST}{AI_GATEWAY_PATH}" if AI_GATEWAY_HOST else ""
AI_GATEWAY_API_KEY = os.environ.get("AI_GATEWAY_API_KEY", "")
AI_GATEWAY_TIMEOUT = 30


class KorusDashboardRestApi(BaseSupersetApi):
    """Дополнительные методы Korus для работы с Дашбоардами"""
    resource_name = "dashboard"
    openapi_spec_tag = "Dashboards"
    class_permission_name = "Dashboard"
    allow_browser_login = True
    method_permission_name = {
        "ai_analysis": "ai_analysis",
    }

    @expose("/client_data", methods=("POST",))
    @protect()
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.client_data",
        log_to_statsd=False,
    )
    def client_data(self) -> Response:
        """
        Takes a list of precalculated data constructed in the client
        and returns it as multi sheet excel file
        ---
        post:
          summary: Saves all charts on the dashboard into single xlsx file
          description: >-
            Takes a list of precalculated data constructed in the client
            and returns it as multi sheet excel file
          requestBody:
            description: >-
              Object consisting of a list of payloads, dashboard_name parameter, 
              result_type paramater and result_format parameter
            required: true
            content:
              application/json:
                schema:
                  $ref: "#/components/schemas/DashboardClientDataRequestSchema"
          responses:
            200:
              description: Query result
              content:
                application/json:
                  schema:
                    $ref: "#/components/schemas/ChartDataResponseSchema"
            400:
              $ref: '#/components/responses/400'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """

        # валидация данных
        json_body = None
        if request.is_json:
            json_body = request.json
        
        if json_body is None:
            return self.response_400(message="Request is not JSON")
        else:
            errors = DashboardClientDataRequestSchema().validate(json_body)
            if errors:
                return self.response_400(message=f"Request body didnt pass schema validation. Errors: {errors}")
 
        # Приступаем к обработке после валидации
        payloads = json_body.get("payload")
        korus_export_info = json_body.get("korus_export_info", {})
        result_format = json_body.get("result_format")

        if result_format in ChartDataResultFormat.table_like():
            if not security_manager.can_access("can_csv", "Superset"):
                return self.response_403()
            
            if result_format == ChartDataResultFormat.XLSX:
                # собираем параметры
                config = app.config
                header_options = config["EXCEL_EXPORT"][ExcelExportDictKey.HEADER]
                engine_options = config["EXCEL_EXPORT"][ExcelExportDictKey.ENGINE]
                period_datasource = self.get_datasource_by_name(SELECTOR_DATASOURCES["Period"])

                # подготовим словарь с итоговым файлом
                file_name = korus_export_info["dashboard"]["title"]
                excel_metadata = {
                    "file_name" : f"{file_name}",
                    "sheets" : [],
                }

                # цикл по "чартам" внутри списка пейлоадов
                for payload in payloads:
                    # общий korus_export_info + правки конкретного пейлоада
                    korus_export_info_copy = copy.deepcopy(korus_export_info)
                    korus_export_info_copy.update(payload.get("korus_export_info"))

                    form_data = payload.get("form_data")

                    viz_type = form_data.get("viz_type", "none")
                    client_data = parse_client_data(viz_type, payload.get("json"), form_data)

                    sheet = build_export_sheet(
                        df=client_data.main,
                        form_data=form_data,
                        # доп. данные для процессоров (второй запрос пивота для "Новинок")
                        extra_data=client_data.extra,
                        korus_export_info=korus_export_info_copy,
                        selectors=payload.get("selectors"),
                        rls_restriction=payload.get("rls_restrictions"),
                        header_options=header_options,
                        period_datasource=period_datasource,
                        sheet_name=korus_export_info_copy["chart"]["title"],
                    )

                    excel_metadata["sheets"].append(
                        {
                            'sheet_name' : sheet.sheet_name,
                            'header_df' : sheet.header_df,
                            'data_df' : sheet.data_df,
                            'data_df_index' : sheet.data_df_index,
                            'title' : sheet.title,
                            'subtitle' : sheet.subtitle,
                            'dashboard_title' : sheet.dashboard_title,
                            'column_formats' : sheet.column_formats,
                        }
                    )

                result = korus_multi_df_to_excel(excel_metadata, **engine_options)
                return XlsxResponse(result, headers=generate_download_headers("xlsx"))
            
            else:
                return self.response_400(message=f"Unsupported result_format: {result_format}")

        else:
            return self.response_400(message=f"Unsupported result_format: {result_format}")
        

    @expose("/ai_analysis", methods=("POST",))
    @protect()
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.ai_analysis",
        log_to_statsd=False,
    )
    def ai_analysis(self) -> Response:
        """
        Принимает предрассчитанные на клиенте данные дашборда
        и возвращает компактный JSON для AI-разбора
        ---
        post:
          summary: Собирает JSON для AI-разбора по всем чартам дашборда
          description: >-
            Принимает то же тело запроса, что и dashboard/client_data
            (список пейлоадов с предрассчитанными данными чартов),
            и собирает компактный JSON без id, SQL и деталей RLS.
            С параметром download=1 возвращает этот JSON клиенту,
            без параметра — отправляет его в AI-гейтвей, который
            присылает готовый отчёт пользователю на почту
          parameters:
          - in: query
            name: download
            schema:
              type: string
              enum: ["1"]
            required: false
            description: Вернуть подготовленный JSON вместо отправки в AI-сервис
          requestBody:
            description: >-
              Объект со списком пейлоадов и korus_export_info
            required: true
            content:
              application/json:
                schema:
                  $ref: "#/components/schemas/DashboardClientDataRequestSchema"
          responses:
            200:
              description: >-
                С download=1 — подготовленный JSON, без параметра —
                подтверждение, что анализ отправлен в AI-сервис
            400:
              $ref: '#/components/responses/400'
            403:
              $ref: '#/components/responses/403'
            500:
              $ref: '#/components/responses/500'
            502:
              description: AI-сервис недоступен или вернул ошибку
        """
        if not request.is_json:
            return self.response_400(message="Request is not JSON")
        json_body = request.json

        errors = DashboardClientDataRequestSchema().validate(json_body)
        if errors:
            return self.response_400(message=f"Request body didnt pass schema validation. Errors: {errors}")

        # иерархия продуктов/рынков для part_of (LLD-003): order_id берём из
        # rls_restrictions payload'а; без него/при ошибке загрузки экспорт
        # уходит без part_of формат это допускает
        parent_maps = {}
        order_id = next(
            (
                (p.get("rls_restrictions") or {}).get("value")
                for p in json_body.get("payload") or []
                if (p.get("rls_restrictions") or {}).get("column") == "order_id"
            ),
            None,
        )
        if order_id is not None:
            parent_maps = load_parent_maps(order_id)

        # конверт для AI-workflow: почта юзера (из сессии, не из тела запроса)
        # отдельно от данных дашборда — в этом же виде уйдёт в гейтвей
        result = {
            "user_email": getattr(g.user, "email", None),
            "dashboard_export": build_dashboard_ai_export(json_body, parent_maps),
        }

        # ?download=1 — вернуть подготовленный JSON клиенту (скачивание/отладка)
        if request.args.get("download") == "1":
            return self.response(200, result=result)

        # без параметра — отправка в гейтвей: он отвечает сразу, а готовый
        # PDF присылает пользователю на почту сам, ждать нам нечего
        # сериализуем сами, а не через json=: по просьбе AI-команды тело
        # идёт минифицированным — без пробелов после разделителей и без
        # \uXXXX-экранирования кириллицы, чтобы не раздувать промпт
        payload = json.dumps(
            {
                "email": result["user_email"],
                "dashboard": result["dashboard_export"],
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ).encode("utf-8")

        if not AI_GATEWAY_URL or not AI_GATEWAY_API_KEY:
            logger.error("AI gateway is not configured: check Vault secrets")
            return self.response(502, message="AI-сервис не настроен")

        try:
            gateway_response = requests.post(
                AI_GATEWAY_URL,
                data=payload,
                headers={
                    "X-Api-Key": AI_GATEWAY_API_KEY,
                    "Content-Type": "application/json",
                },
                timeout=AI_GATEWAY_TIMEOUT,
            )
            gateway_response.raise_for_status()
        except requests.RequestException as ex:
            logger.exception("AI gateway request failed")
            return self.response(502, message=f"AI-сервис недоступен: {ex}")

        return self.response(200, message="Анализ запущен, отчёт придёт на почту")

    @staticmethod
    def get_datasource_by_name(ds_name: str) -> SqlaTable | Response:
        ds: SqlaTable = db.session.query(SqlaTable).filter_by(table_name=ds_name).first()
        if not ds:
            return KorusDashboardRestApi.response(400, message=f"Datasource not found: {ds_name}")
        ds.raise_for_access()
        return ds
