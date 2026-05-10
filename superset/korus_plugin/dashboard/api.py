from __future__ import annotations

import io
import zipfile
import pandas as pd
from typing import Any, TYPE_CHECKING

from flask import request, Response
from flask_appbuilder.api import expose, protect
from superset import app, event_logger, security_manager
from superset.common.query_object import QueryObject
from superset.common.chart_data import ChartDataResultFormat
from superset.connectors.sqla.models import SqlaTable
from superset.constants import SELECTOR_DATASOURCES
from superset.extensions import db
from superset.views.base import generate_download_headers, XlsxResponse
from superset.views.base_api import BaseSupersetApi, statsd_metrics
from superset.korus_plugin.dashboard.schemas import DashboardClientDataRequestSchema
from superset.korus_plugin.korus_export_enum import ExcelExportDictKey
from superset.korus_plugin.korus_export_excel import multi_df_to_excel as korus_multi_df_to_excel
from superset.korus_plugin.korus_export_excel_data_process import (
    korus_extract_excel_headers_from_query_object, 
    korus_excel_export_get_viz_params, 
    korus_excel_export_get_data_df
)
from superset.korus_plugin.korus_utils import process_client_data_json
import copy


class KorusDashboardRestApi(BaseSupersetApi):
    """Дополнительные методы Korus для работы с Дашбоардами"""
    resource_name = "dashboard"
    openapi_spec_tag = "Dashboards"
    class_permission_name = "Dashboard"
    allow_browser_login = True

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
                    # соберем переменные для работы с ними в рамках пейлоада
                    korus_export_info_copy = copy.deepcopy(korus_export_info)
                    payload_korus_export_info = payload.get("korus_export_info")
                    payload_korus_export_inforls_restriction = payload.get("rls_restrictions")
                    payload_korus_export_infoselectors = payload.get("selectors")
                    # обновляем основной объект изменениями для конкретных пейлоадов
                    korus_export_info_copy.update(payload_korus_export_info)
                    
                    query_object = QueryObject(
                        korus_export_info=korus_export_info_copy, 
                        rls_restriction=payload_korus_export_inforls_restriction,
                        selectors=payload_korus_export_infoselectors
                    )

                    headers, dataframe_sorting = korus_extract_excel_headers_from_query_object(query_object, header_options, period_datasource)
                    payload_header_df = pd.DataFrame(headers).sort_values(by="Sort")
                    payload_header_df = payload_header_df[["Name", "Value"]]

                    form_data = payload.get("form_data")
                    # добавляем информацию по сортировке датафрейма
                    form_data["excelDataframeSorting"] = dataframe_sorting
                    # обновляем объект в form_data, поскольку он может быть не полный
                    form_data["korusExportInfo"] = korus_export_info_copy

                    sheet_name = korus_export_info_copy["chart"]["title"]
                    viz_type = form_data.get("viz_type", "none")

                    json_list = payload.get("json")
                    processed_data = process_client_data_json(json_list, viz_type, form_data)
                    # функция возвращает словарь в котором с ключом main_data находятся основные данные для выгрузки
                    payload_data_df = pd.DataFrame(processed_data["main_data"])
                    # с ключом viz_type может хранится информация необходимая для реализации доп. логики.
                    form_data["excelDataframeExtraData"] = pd.DataFrame(processed_data.get(viz_type, []))

                    viz_params =  korus_excel_export_get_viz_params(viz_type, form_data)
                    payload_data_df = korus_excel_export_get_data_df(payload_data_df, viz_type, viz_params)

                    excel_metadata["sheets"].append(
                        {
                            'sheet_name' : sheet_name,
                            'header_df' : payload_header_df,
                            'data_df' : payload_data_df,
                        }
                    )

                result = korus_multi_df_to_excel(excel_metadata, **engine_options)
                return XlsxResponse(result, headers=generate_download_headers("xlsx"))
            
            elif result_format == ChartDataResultFormat.CSV:
                file_name = korus_export_info.get("dashboard", {}).get("title", "dashboard")
                zip_buffer = io.BytesIO()
                with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zf:
                    for payload in payloads:
                        form_data = payload.get("form_data", {})
                        json_list = payload.get("json")
                        viz_type = form_data.get("viz_type", "none")
                        sheet_name = payload.get("korus_export_info", {}).get("chart", {}).get("title", "chart")
                        processed_data = process_client_data_json(json_list, viz_type, form_data)
                        df = pd.DataFrame(processed_data["main_data"])
                        zf.writestr(f"{sheet_name}.csv", df.to_csv(index=False))
                return Response(
                    zip_buffer.getvalue(),
                    mimetype='application/zip',
                    headers={'Content-Disposition': f'attachment; filename="{file_name}.zip"'},
                )
            else:
                return self.response_400(message=f"Unsupported result_format: {result_format}")

        else:
            return self.response_400(message=f"Unsupported result_format: {result_format}")
        

    @staticmethod
    def get_datasource_by_name(ds_name: str) -> SqlaTable | Response:
        ds: SqlaTable = db.session.query(SqlaTable).filter_by(table_name=ds_name).first()
        if not ds:
            return KorusDashboardRestApi.response(400, message=f"Datasource not found: {ds_name}")
        ds.raise_for_access()
        return ds