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
from __future__ import annotations

import contextlib
import json
import logging
from typing import Any, TYPE_CHECKING

import simplejson
from flask import current_app, g, make_response, request, Response, session
from flask_appbuilder.api import expose, protect, BaseApi
from flask_babel import gettext as _
from marshmallow import ValidationError

from superset import is_feature_enabled, security_manager
from superset.async_events.async_query_manager import AsyncQueryTokenException
from superset.charts.api import ChartRestApi
from superset.charts.data.query_context_cache_loader import QueryContextCacheLoader
from superset.charts.post_processing import apply_post_process
from superset.charts.schemas import ChartDataQueryContextSchema
from superset.commands.chart.data.create_async_job_command import (
    CreateAsyncChartDataJobCommand,
)
from superset.commands.chart.data.get_data_command import ChartDataCommand
from superset.commands.chart.exceptions import (
    ChartDataCacheLoadError,
    ChartDataQueryFailedError,
)
from superset.common.chart_data import ChartDataResultFormat, ChartDataResultType
from superset.connectors.sqla.models import BaseDatasource, SqlaTable
from superset.constants import (
    SELECTOR_COLUMNS,
    TARGET_DATASOURCE_COLUMNS_ADV,
    PERIOD_MAPPING_SELECTOR,
    PER_TAG_COLUMN,
    SELECTOR_DATASOURCES,
    DATASOURCE_TYPE,
    PERIOD_COLUMN_NAME,
    MARKET_COLUMN,
    PRODUCT_COLUMN,
    PERIOD_MAPPING_SELECTOR,
    COMPARISON_PERIOD_TYPES,
    DATASOURCE_TYPE,
    TARGET_DATASOURCE,
    PRODUCT_SELECTOR_NAME,
    PERIOD_ORDER_TABLE_NAME,
    PERIOD_ORDER_SELECTOR_COLUMNS,
)
from superset.exceptions import QueryObjectValidationError, SupersetException
from superset.extensions import db
from superset.models.sql_lab import Query
from superset.utils.core import (
    create_zip,
    DatasourceType,
    get_user_id,
    json_int_dttm_ser,
)
from superset.utils.decorators import logs_context
from superset.views.base import CsvResponse, generate_download_headers, XlsxResponse
from superset.views.base_api import statsd_metrics

if TYPE_CHECKING:
    from superset.common.query_context import QueryContext

from flask_appbuilder.api import expose, protect, safe

from superset import app, event_logger
from superset.daos.exceptions import DatasourceNotFound, DatasourceTypeNotSupportedError
from superset.exceptions import SupersetSecurityException
from superset.superset_typing import FlaskResponse
from superset.utils.core import apply_max_row_limit, DatasourceType, flatten_and_unique
from superset.views.base_api import statsd_metrics
from superset.views.utils import get_datasource
from superset.korus_plugin.excel.dispatcher import parse_client_data

from sqlalchemy import (
    Table, Column, MetaData, String, select, and_, bindparam, inspect, text, column, literal_column
)
from sqlalchemy.exc import SQLAlchemyError

logger = logging.getLogger(__name__)


class ChartDataRestApi(ChartRestApi):
    include_route_methods = {"get_data", "data", "client_data", "data_from_cache", "check_selectors", "generate_sql", "get_product_hierarchies", "get_product_tree", "get_product_filters", "get_product_attributes"}

    @expose("/<int:pk>/data/", methods=("GET",))
    @protect()
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.data",
        log_to_statsd=False,
    )
    def get_data(self, pk: int) -> Response:
        """
        Take a chart ID and uses the query context stored when the chart was saved
        to return payload data response.
        ---
        get:
          summary: Return payload data response for a chart
          description: >-
            Takes a chart ID and uses the query context stored when the chart was saved
            to return payload data response.
          parameters:
          - in: path
            schema:
              type: integer
            name: pk
            description: The chart ID
          - in: query
            name: format
            description: The format in which the data should be returned
            schema:
              type: string
          - in: query
            name: type
            description: The type in which the data should be returned
            schema:
              type: string
          - in: query
            name: force
            description: Should the queries be forced to load from the source
            schema:
                type: boolean
          responses:
            200:
              description: Query result
              content:
                application/json:
                  schema:
                    $ref: "#/components/schemas/ChartDataResponseSchema"
            202:
              description: Async job details
              content:
                application/json:
                  schema:
                    $ref: "#/components/schemas/ChartDataAsyncResponseSchema"
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            500:
              $ref: '#/components/responses/500'
        """
        chart = self.datamodel.get(pk, self._base_filters)
        if not chart:
            return self.response_404()

        try:
            json_body = json.loads(chart.query_context)
        except (TypeError, json.decoder.JSONDecodeError):
            json_body = None

        if json_body is None:
            return self.response_400(
                message=_(
                    "Chart has no query context saved. Please save the chart again."
                )
            )

        # override saved query context
        json_body["result_format"] = request.args.get(
            "format", ChartDataResultFormat.JSON
        )
        json_body["result_type"] = request.args.get("type", ChartDataResultType.FULL)
        json_body["force"] = request.args.get("force")

        try:
            query_context = self._create_query_context_from_form(json_body)
            command = ChartDataCommand(query_context)
            command.validate()
        except DatasourceNotFound:
            return self.response_404()
        except QueryObjectValidationError as error:
            return self.response_400(message=error.message)
        except ValidationError as error:
            return self.response_400(
                message=_(
                    "Request is incorrect: %(error)s", error=error.normalized_messages()
                )
            )

        # TODO: support CSV, SQL query and other non-JSON types
        if (
            is_feature_enabled("GLOBAL_ASYNC_QUERIES")
            and query_context.result_format == ChartDataResultFormat.JSON
            and query_context.result_type == ChartDataResultType.FULL
        ):
            return self._run_async(json_body, command)

        try:
            form_data = json.loads(chart.params)
        except (TypeError, json.decoder.JSONDecodeError):
            form_data = {}

        return self._get_data_response(
            command=command, form_data=form_data, datasource=query_context.datasource
        )

    @expose("/data", methods=("POST",))
    @protect()
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.data",
        log_to_statsd=False,
    )
    def data(self) -> Response:
        """
        Take a query context constructed in the client and return payload
        data response for the given query
        ---
        post:
          summary: Return payload data response for the given query
          description: >-
            Takes a query context constructed in the client and returns payload data
            response for the given query.
          requestBody:
            description: >-
              A query context consists of a datasource from which to fetch data
              and one or many query objects.
            required: true
            content:
              application/json:
                schema:
                  $ref: "#/components/schemas/ChartDataQueryContextSchema"
          responses:
            200:
              description: Query result
              content:
                application/json:
                  schema:
                    $ref: "#/components/schemas/ChartDataResponseSchema"
            202:
              description: Async job details
              content:
                application/json:
                  schema:
                    $ref: "#/components/schemas/ChartDataAsyncResponseSchema"
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            500:
              $ref: '#/components/responses/500'
        """
        json_body = None
        if request.is_json:
            json_body = request.json
        elif request.form.get("form_data"):
            # CSV export submits regular form data
            with contextlib.suppress(TypeError, json.JSONDecodeError):
                json_body = json.loads(request.form["form_data"])
        if json_body is None:
            return self.response_400(message=_("Request is not JSON"))

        try:
            query_context = self._create_query_context_from_form(json_body)
            command = ChartDataCommand(query_context)
            command.validate()
        except DatasourceNotFound:
            return self.response_404()
        except QueryObjectValidationError as error:
            return self.response_400(message=error.message)
        except ValidationError as error:
            return self.response_400(
                message=_(
                    "Request is incorrect: %(error)s", error=error.normalized_messages()
                )
            )

        # TODO: support CSV, SQL query and other non-JSON types
        if (
            is_feature_enabled("GLOBAL_ASYNC_QUERIES")
            and query_context.result_format == ChartDataResultFormat.JSON
            and query_context.result_type == ChartDataResultType.FULL
        ):
            return self._run_async(json_body, command)

        form_data = json_body.get("form_data")
        return self._get_data_response(
            command, form_data=form_data, datasource=query_context.datasource
        )

    @expose("/client_data", methods=("POST",))
    @protect()
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.client_data",
        log_to_statsd=False,
    )
    def client_data(self) -> Response:
        """
        Take a calculated data constructed in the client
        and return data payload from it as is
        ---
        post:
          summary: Return payload data response as is
          description: >-
            Takes a precalculated data constructed in the client
            and return data payload from it as is
          requestBody:
            description: >-
              Object consisting of query result object,
              result_type paramater and result_format parameter
            required: true
            content:
              application/json:
                schema:
                  $ref: "#/components/schemas/ChartDataClientDataRequestSchema"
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
            500:
              $ref: '#/components/responses/500'
        """
        json_body = None
        if request.is_json:
            json_body = request.json
        if json_body is None:
            return self.response_400(message=_("Request is not JSON"))
        
        # проверяем структуру пришедших данных
        if json_body.get("result_type") is None:
            return self.response_400(message=_("Missing 'result_type' property in payload"))
        else:
            result_type = json_body.get("result_type")

        if json_body.get("result_format", None) is None:
            return self.response_400(message=_("Missing 'result_format' property in payload"))
        else:
            result_format = json_body.get("result_format")

        if len(json_body.get("rls_restrictions", {})) > 0:
            rls_restriction = json_body.get("rls_restrictions")
        else:
            return self.response(400, message="Missing 'rls_restrictions' property in payload")
        
        if len(json_body.get("selectors", {})) > 0:
            selectors = json_body.get("selectors")
        else:
            return self.response(400, message="Missing 'selectors' property in payload")
        
        if len(json_body.get("korus_export_info", {})) > 0:
            korus_export_info = json_body.get("korus_export_info")
        else:
            return self.response(400, message="Missing 'korus_export_info' property in payload")

        if len(json_body.get("form_data", {})) > 0:
            form_data = json_body.get("form_data")
        else:
            return self.response(400, message="Missing 'form_data' property in payload")

        if len(json_body.get("json", [])) > 0:
            json_list = json_body.get("json")
        else:
            return self.response(400, message="Missing 'json' property in payload")

        # проверяем наличие данных
        viz_type = form_data.get("viz_type", "none")
        client_data = parse_client_data(viz_type, json_list, form_data)

        if client_data.main.empty:
            return self.response(400, message="Missing 'data' object inside 'json' object")

        import pandas as pd

        df = client_data.main

        if result_format in ChartDataResultFormat.table_like():
            if not security_manager.can_access("can_csv", "Superset"):
                return self.response_403()

            config = app.config

            if result_format == ChartDataResultFormat.CSV:
                from superset.utils import csv

                include_index = not isinstance(df.index, pd.RangeIndex)
                result = csv.df_to_escaped_csv(df, index=include_index, **config["CSV_EXPORT"])
                return CsvResponse(result, headers=generate_download_headers("csv"))

            elif result_format == ChartDataResultFormat.XLSX:
                from superset.korus_plugin.excel.sheet_builder import build_export_sheet
                from superset.korus_plugin.excel.enums import ExcelExportDictKey
                from superset.korus_plugin.excel.writer import df_to_excel as korus_df_to_excel

                header_options = config["EXCEL_EXPORT"][ExcelExportDictKey.HEADER]
                period_datasource = self.get_datasource_by_name(SELECTOR_DATASOURCES["Period"])

                sheet = build_export_sheet(
                    df=df,
                    form_data=form_data,
                    extra_data=client_data.extra,
                    korus_export_info=korus_export_info,
                    selectors=selectors,
                    rls_restriction=rls_restriction,
                    header_options=header_options,
                    period_datasource=period_datasource,
                )

                engine_options = config["EXCEL_EXPORT"][ExcelExportDictKey.ENGINE].copy()
                engine_options["sheet_name"] = sheet.sheet_name
                engine_options["data_df_index"] = sheet.data_df_index

                result = korus_df_to_excel(
                    sheet.data_df, sheet.header_df,
                    title=sheet.title, subtitle=sheet.subtitle,
                    dashboard_title=sheet.dashboard_title,
                    column_formats=sheet.column_formats,
                    **engine_options,
                )
                return XlsxResponse(result, headers=generate_download_headers("xlsx"))
            
            else:
                return self.response_400(message=f"Unsupported result_format: {result_format}")

        else:
            return self.response_400(message=f"Unsupported result_format: {result_format}")


    @expose("/check_selectors", methods=("POST",))
    # @protect()
    # @statsd_metrics
    # @event_logger.log_this_with_context(
    #     action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.data",
    #     log_to_statsd=False,
    # )
    @safe
    def check_selectors(self) -> FlaskResponse:
        """
        Получаем значения столбцов для заданных селекторов.
        ---
        post:
          summary: Check selectors and retrieve column values
          requestBody:
            required: true
            content:
              application/json:
                schema:
                  type: object
                  properties:
                    selectors:
                      type: array
                      items:
                        type: string
                      description: List of selectors (e.g., "Market", "100_Market", "Product", "Period")
                    rls_restriction:
                      type: object
                      properties:
                        column:
                          type: string
                          description: Column to filter by
                    datasource_id:
                      type: integer
                      description: Datasource ID (optional, overridden by predefined selector-specific datasource IDs)
                    datasource_type:
                      type: string
                      description: Type of the datasource (optional, overridden by predefined "table" datasource_type)
                  required: ["selectors", "rls_restriction"]
          responses:
            200:
              description: Values fetched for the selectors
            400:
              description: Invalid request, unsupported selector, missing parameters, invalid datasource type, or columns not found
            403:
              description: Permission denied
            404:
              description: Datasource not found
        """
        json_body = None
        if request.is_json:
            json_body = request.json
        selectors = json_body.get("selectors", [])

        if not selectors:
            return self.response(400, message="Missing selectors from request")

        if len(json_body.get("rls_restriction")) > 0:
            rls_restriction = json_body.get("rls_restriction")
        else:
            return self.response(400, message="Missing 'rls_restriction ' in check_selectors payload")

        available_values = []

        market_selectors = None # кэш для селекторов рынков
        product_selectors = None # кэш для селекторов продуктов
        period_df = None  # кэш для данных period_order

        for selector in selectors:
            columns = SELECTOR_COLUMNS.get(selector)
            if not columns:
                return self.response(400, message=f"Unsupported selector: {selector}")

            datasource = self.get_datasource_by_name(SELECTOR_DATASOURCES.get(selector))

            if isinstance(datasource, Response):
                return datasource

            try:
                if selector == "Period":
                    # загружаем period_order один раз для Period и Comparison_period
                    if period_df is None:
                        period_df = datasource._fetch_from_physical_table(
                            table_name=PERIOD_ORDER_TABLE_NAME,
                            column_names=list(PERIOD_ORDER_SELECTOR_COLUMNS),
                            filters={rls_restriction["column"]: rls_restriction["value"]},
                        )
                    period_selector = datasource.generate_period_selector(
                        rls_restriction=rls_restriction,
                        period_df=period_df,
                    )
                    available_values.append(period_selector)
                elif selector == "Comparison_period":
                    if period_df is None:
                        period_df = datasource._fetch_from_physical_table(
                            table_name=PERIOD_ORDER_TABLE_NAME,
                            column_names=list(PERIOD_ORDER_SELECTOR_COLUMNS),
                            filters={rls_restriction["column"]: rls_restriction["value"]},
                        )
                    comparison_period = datasource.generate_comparison_period_selector(
                        rls_restriction=rls_restriction,
                        period_df=period_df,
                    )
                    available_values.append(comparison_period)
                elif selector == "Market" or selector == "100_Market":
                    # если рынки и 100 рынков используют один и тот же источник данных
                    if SELECTOR_DATASOURCES.get("Market") == SELECTOR_DATASOURCES.get("100_Market"):
                        if market_selectors is None:
                            market_selector, market_100_selector = datasource.generate_market_selector(
                                rls_restriction=rls_restriction,
                                requested_selectors=selectors,
                            )
                            market_selectors = (market_selector, market_100_selector)
                        available_values.append(market_selectors[0] if selector == "Market" else market_selectors[1])
                    # если рынки и 100 рынков используют разные источники данных
                    else:
                        market_selector, market_100_selector = datasource.generate_market_selector(
                            rls_restriction=rls_restriction,
                            requested_selectors=selectors,
                        )
                        available_values.append(market_selector if selector == "Market" else market_100_selector)
                elif selector == "Product" or selector == "100_Product":
                    # если продукты и 100 продуктов используют один и тот же источник данных
                    if SELECTOR_DATASOURCES.get("Product") == SELECTOR_DATASOURCES.get("100_Product"):
                        if product_selectors is None:
                            product_selector, product_100_selector = datasource.generate_product_selector(
                                rls_restriction=rls_restriction,
                                requested_selectors=selectors,
                            )
                            product_selectors = (product_selector, product_100_selector)
                        available_values.append(product_selectors[0] if selector == "Product" else product_selectors[1])
                    # если продукты и 100 продуктов используют разные источники данных
                    else:
                        product_selector, product_100_selector = datasource.generate_product_selector(
                            rls_restriction=rls_restriction,
                            requested_selectors=selectors,
                        )
                        available_values.append(product_selector if selector == "Product" else product_100_selector)
            except ValueError as ex:
                return self.response(400, message=str(ex))
            except KeyError:
                return self.response(400, message=f"Columns {columns} do not exist for selector {selector}")

        return self.response(200, selectors=list(available_values))

    @staticmethod
    def get_datasource_id_by_name(ds_name: str):
        ds: SqlaTable = db.session.query(SqlaTable).filter_by(table_name=ds_name).first()
        return ds.id

    @expose("/product_attributes", methods=("POST",))
    @safe
    def get_product_attributes(self) -> FlaskResponse:
        """
        Возвращает атрибуты продуктов на запрошенных уровнях иерархии.
        ---
        post:
          summary: Get product attributes at hierarchy levels
          requestBody:
            required: true
            content:
              application/json:
                schema:
                  type: object
                  properties:
                    rls_restriction:
                      type: object
                    products:
                      type: array
                      items:
                        type: object
                        properties:
                          prod_tag:
                            type: string
                          hier_num:
                            type: integer
                    levels:
                      type: array
                      items:
                        type: string
                    soft_chars:
                      type: array
                      items:
                        type: string
          responses:
            200:
              description: Product attributes
            400:
              description: Invalid request
            500:
              description: Internal server error
        """
        try:
            if not request.is_json:
                return self.response(400, message="JSON body required")

            body = request.json or {}
            rls_restriction = body.get("rls_restriction", {})
            products = body.get("products", [])
            levels = body.get("levels", [])
            soft_chars = body.get("soft_chars", [])

            if not levels and not soft_chars:
                return self.response(200, result=[])

            datasource = self.get_datasource_by_name(
                SELECTOR_DATASOURCES[PRODUCT_SELECTOR_NAME]
            )
            if isinstance(datasource, Response):
                return datasource

            result = datasource.get_product_attributes(
                products=products,
                levels=levels,
                rls_restriction=rls_restriction,
            )

            # Плавающие характеристики лежат плоско в soft_chars_order, без иерархии,
            # забираем их отдельным запросом и доклеиваем в те же строки по prod_tag
            if soft_chars:
                chars_by_tag = datasource.get_product_soft_chars(
                    products=products,
                    soft_chars=soft_chars,
                    rls_restriction=rls_restriction,
                )
                for row in result:
                    tag_chars = chars_by_tag.get(row["prod_tag"], {})
                    for char_name in soft_chars:
                        row[char_name] = tag_chars.get(char_name)
                        
            return self.response(200, result=result)

        except ValueError as ex:
            return self.response(400, message=str(ex))
        except Exception as ex:
            logger.error("Error in get_product_attributes: %s", ex, exc_info=True)
            return self.response(500, message="Internal server error")

    @staticmethod
    def get_datasource_by_name(ds_name: str) -> SqlaTable | Response:
        ds: SqlaTable = db.session.query(SqlaTable).filter_by(table_name=ds_name).first()
        if not ds:
            return ChartRestApi.response(400, message=f"Datasource not found: {ds_name}")
        ds.raise_for_access()
        return ds

    @expose("/product_hierarchies", methods=("POST",))
    @safe
    def get_product_hierarchies(self) -> FlaskResponse:
        """
        Получаем список доступных иерархий продуктов.
        ---
        post:
          summary: Get product hierarchies
          requestBody:
            required: true
            content:
              application/json:
                schema:
                  type: object
                  properties:
                    rls_restriction:
                      type: object
                      properties:
                        column:
                          type: string
                          description: Column to filter RLS
                        value:
                          type: integer
                          description: Value to filter RLS
                  required: ["rls_restriction"]
          responses:
            200:
              description: Product hierarchies
            400:
              description: Invalid request, missing parameters, or empty JSON body
            403:
              description: Permission denied
            500:
              description: Internal server error
        """
        try:
            if not request.is_json:
                return self.response(400, message="Invalid request: JSON body required")

            json_body = request.json
            if not json_body:
                return self.response(400, message="Invalid request: Empty JSON body")

            rls_restriction = json_body.get("rls_restriction", {})
            if not rls_restriction:
                return self.response(400, message="Missing 'rls_restriction ' in get_product_hierarchies payload")

            datasource = self.get_datasource_by_name(SELECTOR_DATASOURCES[PRODUCT_SELECTOR_NAME])

            if isinstance(datasource, Response):
                return datasource

            product_hierarchies = datasource.get_product_hierarchies(
                rls_restriction=rls_restriction,
            )

            return self.response(200, result=product_hierarchies)

        except SupersetSecurityException as sec_ex:
            logger.warning("Permission denied for product hierarchies request")
            return self.response(403, message="Permission denied")

        except (SQLAlchemyError, SupersetException) as ex:
            logger.error(f"Server error in get_product_hierarchies: {ex}")
            return self.response(500, message="Internal server error")

        except Exception as ex:
            logger.error(f"Unexpected error in get_product_hierarchies: {ex}", exc_info=True)
            return self.response(500, message="An unexpected error occurred")

    @staticmethod
    def _add_filter_to_query(column_name, values, where_conditions, column_mapping):
        if values:
            unique_values = list(set(values))
            where_conditions.append(
                column(column_mapping[column_name]).in_(bindparam(column_name.lower(), unique_values, expanding=True))
            )

    @expose("/data/<cache_key>", methods=("GET",))
    @protect()
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}"
        f".data_from_cache",
        log_to_statsd=False,
    )
    def data_from_cache(self, cache_key: str) -> Response:
        """
        Take a query context cache key and return payload
        data response for the given query.
        ---
        get:
          summary: Return payload data response for the given query
          description: >-
            Takes a query context cache key and returns payload data
            response for the given query.
          parameters:
          - in: path
            schema:
              type: string
            name: cache_key
          responses:
            200:
              description: Query result
              content:
                application/json:
                  schema:
                    $ref: "#/components/schemas/ChartDataResponseSchema"
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            404:
              $ref: '#/components/responses/404'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        try:
            cached_data = self._load_query_context_form_from_cache(cache_key)
            # Set form_data in Flask Global as it is used as a fallback
            # for async queries with jinja context
            setattr(g, "form_data", cached_data)
            query_context = self._create_query_context_from_form(cached_data)
            command = ChartDataCommand(query_context)
            command.validate()
        except ChartDataCacheLoadError:
            return self.response_404()
        except ValidationError as error:
            return self.response_400(
                message=_("Request is incorrect: %(error)s", error=error.messages)
            )

        return self._get_data_response(command, True, cached_data)

    def _run_async(
        self, form_data: dict[str, Any], command: ChartDataCommand
    ) -> Response:
        """
        Execute command as an async query.
        """
        # First, look for the chart query results in the cache.
        with contextlib.suppress(ChartDataCacheLoadError):
            result = command.run(force_cached=True)
            if result is not None:
                return self._send_chart_response(result, form_data)
        # Otherwise, kick off a background job to run the chart query.
        # Clients will either poll or be notified of query completion,
        # at which point they will call the /data/<cache_key> endpoint
        # to retrieve the results.
        async_command = CreateAsyncChartDataJobCommand()
        try:
            async_command.validate(request)
        except AsyncQueryTokenException:
            return self.response_401()

        result = async_command.run(form_data, get_user_id())
        return self.response(202, **result)

    def _send_chart_response(
        self,
        result: dict[Any, Any],
        form_data: dict[str, Any] | None = None,
        datasource: BaseDatasource | Query | None = None,
    ) -> Response:
        result_type = result["query_context"].result_type
        result_format = result["query_context"].result_format

        # Post-process the data so it matches the data presented in the chart.
        # This is needed for sending reports based on text charts that do the
        # post-processing of data, eg, the pivot table.
        if result_type == ChartDataResultType.POST_PROCESSED:
            result = apply_post_process(result, form_data, datasource)

        if result_format in ChartDataResultFormat.table_like():
            # Verify user has permission to export file
            if not security_manager.can_access("can_csv", "Superset"):
                return self.response_403()

            if not result["queries"]:
                return self.response_400(_("Empty query result"))

            is_csv_format = result_format == ChartDataResultFormat.CSV

            if len(result["queries"]) == 1:
                # return single query results
                data = result["queries"][0]["data"]
                if is_csv_format:
                    return CsvResponse(data, headers=generate_download_headers("csv"))

                return XlsxResponse(data, headers=generate_download_headers("xlsx"))

            # return multi-query results bundled as a zip file
            def _process_data(query_data: Any) -> Any:
                if result_format == ChartDataResultFormat.CSV:
                    encoding = current_app.config["CSV_EXPORT"].get("encoding", "utf-8")
                    return query_data.encode(encoding)
                return query_data

            files = {
                f"query_{idx + 1}.{result_format}": _process_data(query["data"])
                for idx, query in enumerate(result["queries"])
            }
            return Response(
                create_zip(files),
                headers=generate_download_headers("zip"),
                mimetype="application/zip",
            )

        if result_format == ChartDataResultFormat.JSON:
            
            # добавляем маппинг формул фактов и new_json флаг в result
            from superset.connectors.sqla.models import SqlaTable

            # если нет facts_mapping или estimated_facts, то берем их из кеша
            facts_mapping = []
            if result["queries"] and "facts_mapping" in result["queries"][0]:
                facts_mapping = result["queries"][0]["facts_mapping"]
            else:
                facts_mapping = getattr(datasource, '_facts_mapping', [])

            estimated_facts = []
            if result["queries"] and "estimated_facts" in result["queries"][0]:
                estimated_facts = result["queries"][0]["estimated_facts"]
            else:
                estimated_facts = getattr(datasource, '_estimated_facts', [])

            new_json_flag = False

            # если инстанс датасета не содержит маппинг формул фактов, то берем его из класса SqlaTable
            if datasource and isinstance(datasource, SqlaTable):
              # получаем facts_mapping из класса если нужно
              if not facts_mapping:
                facts_mapping = SqlaTable._current_facts_mapping.get(datasource.id, [])
             # получаем estimated_facts из класса если нужно
              if not estimated_facts:
                estimated_facts = SqlaTable._current_estimated_facts.get(datasource.id, [])
              # получаем new_json флаг если это JSON dataset
              if datasource.is_json_dataset:
                  new_json_flag = str(datasource.json_structure.get("new_json", False)).lower() == "true"

            facts_mapping = facts_mapping or []

            # сохраняем data и columns до post-processing для передачи фронту
            virtual_table_data_list = getattr(datasource, '_virtual_table_data', None)
            virtual_table_colnames_list = getattr(datasource, '_virtual_table_colnames', None)
            
            # сохраняем списки периодов для передачи в response
            period_list = getattr(datasource, '_period_list', None)
            comparison_period_list = getattr(datasource, '_comparison_period_list', None)
            comparison_period_prev_list = getattr(datasource, '_comparison_period_prev_list', None)
            
            # добавляем data и columns для virtual table в response
            if virtual_table_data_list is not None and len(virtual_table_data_list) > 0:
                # если количество data в virtual_table_data_list равно количеству queries в result, то перезаписываем data и columns для каждого query
                if len(virtual_table_data_list) == len(result["queries"]):
                    for idx, query_result in enumerate(result["queries"]):
                        query_result["data"] = virtual_table_data_list[idx]
                        query_result["colnames"] = virtual_table_colnames_list[idx]
                # если количество data в virtual_table_data_list не равно количеству queries в result, то перезаписываем data и columns для каждого query
                else:
                    executed_idx = 0
                    for query_idx, query_result in enumerate(result["queries"]):
                        if not query_result.get("is_cached") and executed_idx < len(virtual_table_data_list):
                            query_result["data"] = virtual_table_data_list[executed_idx]
                            query_result["colnames"] = virtual_table_colnames_list[executed_idx]
                            executed_idx += 1
            
            # добавляем selected_period в response только для JSON датасетов
            # period всегда присутствует, comparison_period может быть пустым списком
            if datasource and isinstance(datasource, SqlaTable) and datasource.is_json_dataset:
                for idx, query_result in enumerate(result["queries"]):
                    
                    cached_selected_period = query_result.get("selected_period")
                    if cached_selected_period and (
                        cached_selected_period.get("period") or 
                        cached_selected_period.get("comparison_period")
                    ):
                        # уже есть в результате из кеша
                        continue

                    if period_list is not None and idx < len(period_list):
                        period_values = period_list[idx] if period_list[idx] else []
                        comparison_values = []
                        if comparison_period_list and idx < len(comparison_period_list) and comparison_period_list[idx]:
                            comparison_values = comparison_period_list[idx]
                        
                        comparison_prev_values = []
                        if comparison_period_prev_list and idx < len(comparison_period_prev_list) and comparison_period_prev_list[idx]:
                            comparison_prev_values = comparison_period_prev_list[idx]
                        
                        query_result["selected_period"] = {
                            "period": period_values,
                            "comparison_period": comparison_values,
                            "comparison_period_prev": comparison_prev_values,
                        }
                    else:
                        # если периодов нет, добавляем пустые списки
                        query_result["selected_period"] = {
                            "period": [],
                            "comparison_period": [],
                            "comparison_period_prev": [],
                        }

            result = result["queries"]
            # при передаче флага drop_nulls нужно почистить result от ключей которые null
            if form_data:
                # в качестве форм даты могут передать полное тело запроса
                # в таком случае посмотрим, нет ли форм даты внутри форм даты
                actual_form_data = form_data.get("form_data", None)
                not_none_form_data = actual_form_data if actual_form_data is not None else form_data
                if not_none_form_data.get("drop_nulls", False):
                    for result_query in result:
                        result_data = result_query.get("data", [])
                        no_nulls_result_data = [
                            { k : v for k, v in data_row.items() if v is not None } 
                            for data_row in result_data 
                        ]
                        result_query["data"] = no_nulls_result_data

            response_payload = {
                "result": result,
                "facts_mapping": facts_mapping,
                "estimated_facts": estimated_facts,
                "new_json": new_json_flag
            }

            if datasource and isinstance(datasource, SqlaTable):
                SqlaTable.clear_facts_mapping_cache()
                datasource.reset_facts_mapping_state()
                for attr in (
                    "_virtual_table_data",
                    "_virtual_table_colnames",
                    "_period_list",
                    "_comparison_period_list",
                    "_comparison_period_prev_list",
                    "_period_type_annotation_flags",
                ):
                    if hasattr(datasource, attr):
                        setattr(datasource, attr, [])

            response_data = simplejson.dumps(
                response_payload,
                default=json_int_dttm_ser,
                ignore_nan=True,
            )
            resp = make_response(response_data, 200)
            resp.headers["Content-Type"] = "application/json; charset=utf-8"
            return resp

        return self.response_400(message=f"Unsupported result_format: {result_format}")

    def _get_data_response(
        self,
        command: ChartDataCommand,
        force_cached: bool = False,
        form_data: dict[str, Any] | None = None,
        datasource: BaseDatasource | Query | None = None,
    ) -> Response:
        from superset.connectors.sqla.models import SqlaTable
        try:
            result = command.run(force_cached=force_cached)
        except ChartDataCacheLoadError as exc:
            if datasource and isinstance(datasource, SqlaTable):
                SqlaTable.clear_facts_mapping_cache()
                datasource.reset_facts_mapping_state()
            return self.response_422(message=exc.message)
        except ChartDataQueryFailedError as exc:
            if datasource and isinstance(datasource, SqlaTable):
                SqlaTable.clear_facts_mapping_cache()
                datasource.reset_facts_mapping_state()
            return self.response_400(message=exc.message)

        return self._send_chart_response(result, form_data, datasource)

    # pylint: disable=invalid-name
    def _load_query_context_form_from_cache(self, cache_key: str) -> dict[str, Any]:
        return QueryContextCacheLoader.load(cache_key)

    def _map_form_data_datasource_to_dataset_id(
        self, form_data: dict[str, Any]
    ) -> dict[str, Any]:
        return {
            "dataset_id": form_data.get("datasource", {}).get("id")
            if isinstance(form_data.get("datasource"), dict)
            and form_data.get("datasource", {}).get("type")
            == DatasourceType.TABLE.value
            else None,
            "slice_id": form_data.get("form_data", {}).get("slice_id"),
        }

    @logs_context(context_func=_map_form_data_datasource_to_dataset_id)
    def _create_query_context_from_form(
        self, form_data: dict[str, Any]
    ) -> QueryContext:
        try:
            return ChartDataQueryContextSchema().load(form_data)
        except KeyError as ex:
            raise ValidationError("Request is incorrect") from ex
        except ValidationError as error:
            raise error
