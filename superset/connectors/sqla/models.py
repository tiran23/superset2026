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
# pylint: disable=too-many-lines
from __future__ import annotations

import builtins
import dataclasses
import json
import logging
import os
import re
import uuid
import copy
import time
from collections import defaultdict
from collections.abc import Hashable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from json.decoder import JSONDecodeError
from typing import Any, Callable, Optional, cast

import dateutil.parser
import numpy as np
import pandas as pd
import sqlalchemy as sa
import sqlparse
from flask import Markup, escape
from flask_appbuilder import Model
from flask_appbuilder.security.sqla.models import User
from flask_babel import gettext as __
from flask_babel import lazy_gettext as _
from jinja2.exceptions import TemplateError
from sqlalchemy import (Boolean, Column, DateTime, Enum, ForeignKey, Integer,
                        String, Table, Text, and_, bindparam, case)
from sqlalchemy import column
from sqlalchemy import (inspect, literal, literal_column, or_, select,
                        text, update, union_all)
from sqlalchemy.engine.base import Connection
from sqlalchemy.ext.declarative import declared_attr
from sqlalchemy.ext.hybrid import hybrid_property
from sqlalchemy.orm import (Mapped, Query, RelationshipProperty, backref,
                            foreign, reconstructor, relationship)
from sqlalchemy.orm.mapper import Mapper
from sqlalchemy.schema import UniqueConstraint
from sqlalchemy.sql import ColumnElement, column, literal_column, table
from sqlalchemy.sql.elements import ColumnClause, TextClause
from sqlalchemy.sql.expression import Label, TextAsFrom
from sqlalchemy.sql.selectable import Alias, TableClause
from superset import app, db, is_feature_enabled, security_manager
from superset.bi_facts.services.bi_fact_repository import BiFactRepository
from superset.bi_facts.services.base_fact_resolver import BaseFactResolver
from superset.commands.dataset.exceptions import DatasetNotFoundError
from superset.common.db_query_status import QueryStatus
from superset.connectors.sqla.utils import (get_columns_description,
                                            get_physical_table_metadata,
                                            get_virtual_table_metadata)

from superset.constants import (CHART_PREVIEW_DATA,
                                COLUMN_MAPPING, COM_ID_COLUMN,
                                COMPARISON_PERIOD_TYPES, DATASOURCE_TYPE,
                                EMPTY_STRING, EXT_CODE_COLUMN, FULLDESC_COLUMN,
                                FULLDESC_SPLITTED_COLUMN, JSON_PREFIX,
                                LABEL_TRANSFORMATION_RULES, MARKET_COLUMN,
                                NO_SELECTOR, NULL_STRING, PER_TAG_COLUMN,
                                PERIOD_COLUMN_NAME, PERIOD_MAPPING_SELECTOR,
                                PROD_HIER_LEVEL_COLUMN, PROD_LEVEL_COLUMN,
                                PROD_LEVEL_NAME_COLUMN, PROD_NAME_COLUMN,
                                PRODUCT_COLUMN, SELECTOR_DATASOURCES,
                                SELECTOR_KEYS, SOURCE_DATA_COLUMN,
                                SQL_RULE_COLUMN, TEMP_TABLE_BATCH_SIZE,
                                TEMP_TABLE_THRESHOLD, VALID_AGG_FUNCTIONS,
                                VIRTUAL_TABLE_PERIOD_TYPE_COLUMN,
                                VIRTUAL_TABLE_PERIOD_TYPE_COMPARISON,
                                VIRTUAL_TABLE_PERIOD_TYPE_CURRENT,
                                VIRTUAL_TABLE_PERIOD_TYPE_UNKNOWN,
                                WHERE_FILTER_CONDITIONS, SelectorKeys, ALIAS_COLUMNS_FACTS,
                                PERIOD_ORDER_TABLE_NAME, PERIOD_ORDER_SELECTOR_COLUMNS,
                                PRODUCT_ORDER_TABLE_NAME,
                                PROD_HIER_SEPARATOR, HIER_NUM_COLUMN, 
                                BASIC_PROD_NAMES_INLINE_LIMIT,)
from superset.db_engine_specs.base import BaseEngineSpec, TimestampExpression
from superset.exceptions import (ColumnNotFoundException,
                                 DatasetInvalidPermissionEvaluationException,
                                 QueryClauseValidationException,
                                 QueryObjectValidationError,
                                 SupersetGenericDBErrorException,
                                 SupersetSecurityException)
from superset.jinja_context import (BaseTemplateProcessor, ExtraCache,
                                    get_template_processor)
from superset.korus_plugin.custom_models import BiFactList
from superset.korus_plugin.json_dataset_types import PreAggConfig, JsonQueryContext
from superset.models.annotations import Annotation
from superset.models.core import Database
from superset.models.helpers import (AuditMixinNullable, CertificationMixin,
                                     ExploreMixin, ImportExportMixin,
                                     QueryResult, QueryStringExtended,
                                     validate_adhoc_subquery)
from superset.models.slice import Slice
from superset.sql_parse import ParsedQuery, sanitize_clause
from superset.superset_typing import (AdhocColumn, AdhocMetric, FilterValue,
                                      FilterValues, Metric, QueryObjectDict,
                                      ResultSetColumnType)
from superset.utils import core as utils
from superset.utils.backports import StrEnum
from superset.utils.core import (DatasourceType, GenericDataType, MediumText,
                                 SelectorValues, error_msg_from_exception,
                                 flatten_and_unique, get_dataset_by_name,
                                 is_adhoc_column, json_dumps_w_dates)

config = app.config
metadata = Model.metadata  # pylint: disable=no-member
logger = logging.getLogger(__name__)
ADVANCED_DATA_TYPES = config["ADVANCED_DATA_TYPES"]
VIRTUAL_TABLE_ALIAS = "virtual_table"

# a non-exhaustive set of additive metrics
ADDITIVE_METRIC_TYPES = {
    "count",
    "sum",
    "doubleSum",
}
ADDITIVE_METRIC_TYPES_LOWER = {op.lower() for op in ADDITIVE_METRIC_TYPES}


@dataclass
class MetadataResult:
    added: list[str] = field(default_factory=list)
    removed: list[str] = field(default_factory=list)
    modified: list[str] = field(default_factory=list)

METRIC_FORM_DATA_PARAMS = [
    "metric",
    "metric_2",
    "metrics",
    "metrics_b",
    "percent_metrics",
    "secondary_metric",
    "size",
    "timeseries_limit_metric",
    "x",
    "y",
]

COLUMN_FORM_DATA_PARAMS = [
    "all_columns",
    "all_columns_x",
    "columns",
    "entity",
    "groupby",
    "order_by_cols",
    "series",
]


class DatasourceKind(StrEnum):
    VIRTUAL = "virtual"
    PHYSICAL = "physical"
    JSON = "json"


class BaseDatasource(
    AuditMixinNullable, ImportExportMixin
):  # pylint: disable=too-many-public-methods
    """A common interface to objects that are queryable
    (tables and datasources)"""

    # ---------------------------------------------------------------
    # class attributes to define when deriving BaseDatasource
    # ---------------------------------------------------------------
    __tablename__: str | None = None  # {connector_name}_datasource
    baselink: str | None = None  # url portion pointing to ModelView endpoint

    owner_class: User | None = None

    # Used to do code highlighting when displaying the query in the UI
    query_language: str | None = None

    # Only some datasources support Row Level Security
    is_rls_supported: bool = False

    @property
    def name(self) -> str:
        # can be a Column or a property pointing to one
        raise NotImplementedError()

    # ---------------------------------------------------------------

    # Columns
    id = Column(Integer, primary_key=True)
    description = Column(Text)
    default_endpoint = Column(Text)
    is_featured = Column(Boolean, default=False)  # TODO deprecating
    filter_select_enabled = Column(Boolean, default=True)
    offset = Column(Integer, default=0)
    cache_timeout = Column(Integer)
    params = Column(String(1000))
    perm = Column(String(1000))
    schema_perm = Column(String(1000))
    is_managed_externally = Column(Boolean, nullable=False, default=False)
    external_url = Column(Text, nullable=True)

    sql: str | None = None
    owners: list[User]
    update_from_object_fields: list[str]

    extra_import_fields = ["is_managed_externally", "external_url"]

    @property
    def kind(self) -> DatasourceKind:
        if self.sql and self.sql.strip().startswith(JSON_PREFIX):
            return DatasourceKind.JSON
        return DatasourceKind.VIRTUAL if self.sql else DatasourceKind.PHYSICAL

    @property
    def owners_data(self) -> list[dict[str, Any]]:
        return [
            {
                "first_name": o.first_name,
                "last_name": o.last_name,
                "username": o.username,
                "id": o.id,
            }
            for o in self.owners
        ]

    @property
    def is_virtual(self) -> bool:
        return self.kind == DatasourceKind.VIRTUAL

    @declared_attr
    def slices(self) -> RelationshipProperty:
        return relationship(
            "Slice",
            overlaps="table",
            primaryjoin=lambda: and_(
                foreign(Slice.datasource_id) == self.id,
                foreign(Slice.datasource_type) == self.type,
            ),
        )

    columns: list[TableColumn] = []
    metrics: list[SqlMetric] = []

    @property
    def type(self) -> str:
        raise NotImplementedError()

    @property
    def uid(self) -> str:
        """Unique id across datasource types"""
        return f"{self.id}__{self.type}"

    @property
    def column_names(self) -> list[str]:
        return sorted([c.column_name for c in self.columns], key=lambda x: x or "")

    @property
    def columns_types(self) -> dict[str, str]:
        return {c.column_name: c.type for c in self.columns}

    @property
    def main_dttm_col(self) -> str:
        return "timestamp"

    @property
    def datasource_name(self) -> str:
        raise NotImplementedError()

    @property
    def connection(self) -> str | None:
        """String representing the context of the Datasource"""
        return None

    @property
    def schema(self) -> str | None:
        """String representing the schema of the Datasource (if it applies)"""
        return None

    @property
    def filterable_column_names(self) -> list[str]:
        return sorted([c.column_name for c in self.columns if c.filterable])

    @property
    def dttm_cols(self) -> list[str]:
        return []

    @property
    def url(self) -> str:
        return f"/{self.baselink}/edit/{self.id}"

    @property
    def explore_url(self) -> str:
        if self.default_endpoint:
            return self.default_endpoint
        return f"/explore/?datasource_type={self.type}&datasource_id={self.id}"

    @property
    def column_formats(self) -> dict[str, str | None]:
        return {m.metric_name: m.d3format for m in self.metrics if m.d3format}

    @property
    def currency_formats(self) -> dict[str, dict[str, str | None] | None]:
        return {m.metric_name: m.currency_json for m in self.metrics if m.currency_json}

    def add_missing_metrics(self, metrics: list[SqlMetric]) -> None:
        existing_metrics = {m.metric_name for m in self.metrics}
        for metric in metrics:
            if metric.metric_name not in existing_metrics:
                metric.table_id = self.id
                self.metrics.append(metric)

    @property
    def short_data(self) -> dict[str, Any]:
        """Data representation of the datasource sent to the frontend"""
        return {
            "edit_url": self.url,
            "id": self.id,
            "uid": self.uid,
            "schema": self.schema,
            "name": self.name,
            "type": self.type,
            "connection": self.connection,
            "creator": str(self.created_by),
        }

    @property
    def select_star(self) -> str | None:
        pass

    @property
    def order_by_choices(self) -> list[tuple[str, str]]:
        choices = []
        # self.column_names return sorted column_names
        for column_name in self.column_names:
            column_name = str(column_name or "")
            choices.append(
                (json.dumps([column_name, True]), f"{column_name} " + __("[asc]"))
            )
            choices.append(
                (json.dumps([column_name, False]), f"{column_name} " + __("[desc]"))
            )
        return choices

    @property
    def verbose_map(self) -> dict[str, str]:
        verb_map = {"__timestamp": "Time"}
        verb_map.update(
            {o.metric_name: o.verbose_name or o.metric_name for o in self.metrics}
        )
        verb_map.update(
            {o.column_name: o.verbose_name or o.column_name for o in self.columns}
        )
        return verb_map

    @property
    def data(self) -> dict[str, Any]:
        """Data representation of the datasource sent to the frontend"""
        return {
            # simple fields
            "id": self.id,
            "uid": self.uid,
            "column_formats": self.column_formats,
            "currency_formats": self.currency_formats,
            "description": self.description,
            "database": self.database.data,  # pylint: disable=no-member
            "default_endpoint": self.default_endpoint,
            "filter_select": self.filter_select_enabled,  # TODO deprecate
            "filter_select_enabled": self.filter_select_enabled,
            "name": self.name,
            "datasource_name": self.datasource_name,
            "table_name": self.datasource_name,
            "type": self.type,
            "schema": self.schema,
            "offset": self.offset,
            "cache_timeout": self.cache_timeout,
            "params": self.params,
            "perm": self.perm,
            "edit_url": self.url,
            # sqla-specific
            "sql": self.sql,
            # one to many
            "columns": [o.data for o in self.columns],
            "metrics": [o.data for o in self.metrics],
            # TODO deprecate, move logic to JS
            "order_by_choices": self.order_by_choices,
            "owners": [owner.id for owner in self.owners],
            "verbose_map": self.verbose_map,
            "select_star": self.select_star,
        }

    def data_for_slices(  # pylint: disable=too-many-locals
        self, slices: list[Slice]
    ) -> dict[str, Any]:
        """
        The representation of the datasource containing only the required data
        to render the provided slices.

        Used to reduce the payload when loading a dashboard.
        """
        data = self.data
        metric_names = set()
        column_names = set()
        for slc in slices:
            form_data = slc.form_data
            # pull out all required metrics from the form_data
            for metric_param in METRIC_FORM_DATA_PARAMS:
                for metric in utils.as_list(form_data.get(metric_param) or []):
                    metric_names.add(utils.get_metric_name(metric))
                    if utils.is_adhoc_metric(metric):
                        column_ = metric.get("column") or {}
                        if column_name := column_.get("column_name"):
                            column_names.add(column_name)

            # Columns used in query filters
            column_names.update(
                filter_["subject"]
                for filter_ in form_data.get("adhoc_filters") or []
                if filter_.get("clause") == "WHERE" and filter_.get("subject")
            )

            # columns used by Filter Box
            column_names.update(
                filter_config["column"]
                for filter_config in form_data.get("filter_configs") or []
                if "column" in filter_config
            )

            # for legacy dashboard imports which have the wrong query_context in them
            try:
                query_context = slc.get_query_context()
            except DatasetNotFoundError:
                query_context = None

            # legacy charts don't have query_context charts
            if query_context:
                column_names.update(
                    [
                        utils.get_column_name(column_)
                        for query in query_context.queries
                        for column_ in query.columns
                    ]
                    or []
                )
            else:
                _columns = [
                    (
                        utils.get_column_name(column_)
                        if utils.is_adhoc_column(column_)
                        else column_
                    )
                    for column_param in COLUMN_FORM_DATA_PARAMS
                    for column_ in utils.as_list(form_data.get(column_param) or [])
                ]
                column_names.update(_columns)

        filtered_metrics = [
            metric
            for metric in data["metrics"]
            if metric["metric_name"] in metric_names
        ]

        filtered_columns: list[Column] = []
        column_types: set[GenericDataType] = set()
        for column_ in data["columns"]:
            generic_type = column_.get("type_generic")
            if generic_type is not None:
                column_types.add(generic_type)
            if column_["column_name"] in column_names:
                filtered_columns.append(column_)

        data["column_types"] = list(column_types)
        del data["description"]
        data.update({"metrics": filtered_metrics})
        data.update({"columns": filtered_columns})
        verbose_map = {"__timestamp": "Time"}
        verbose_map.update(
            {
                metric["metric_name"]: metric["verbose_name"] or metric["metric_name"]
                for metric in filtered_metrics
            }
        )
        verbose_map.update(
            {
                column_["column_name"]: column_["verbose_name"]
                or column_["column_name"]
                for column_ in filtered_columns
            }
        )
        data["verbose_map"] = verbose_map

        return data

    @staticmethod
    def filter_values_handler(  # pylint: disable=too-many-arguments
        values: FilterValues | None,
        operator: str,
        target_generic_type: GenericDataType,
        target_native_type: str | None = None,
        is_list_target: bool = False,
        db_engine_spec: builtins.type[BaseEngineSpec] | None = None,
        db_extra: dict[str, Any] | None = None,
    ) -> FilterValues | None:
        if values is None:
            return None

        def handle_single_value(value: FilterValue | None) -> FilterValue | None:
            if operator == utils.FilterOperator.TEMPORAL_RANGE:
                return value
            if (
                isinstance(value, (float, int))
                and target_generic_type == utils.GenericDataType.TEMPORAL
                and target_native_type is not None
                and db_engine_spec is not None
            ):
                value = db_engine_spec.convert_dttm(
                    target_type=target_native_type,
                    dttm=datetime.utcfromtimestamp(value / 1000),
                    db_extra=db_extra,
                )
                value = literal_column(value)
            if isinstance(value, str):
                value = value.strip("\t\n")

                if (
                    target_generic_type == utils.GenericDataType.NUMERIC
                    and operator
                    not in {
                        utils.FilterOperator.ILIKE,
                        utils.FilterOperator.LIKE,
                    }
                ):
                    # For backwards compatibility and edge cases
                    # where a column data type might have changed
                    return utils.cast_to_num(value)
                if value == NULL_STRING:
                    return None
                if value == EMPTY_STRING:
                    return ""
            if target_generic_type == utils.GenericDataType.BOOLEAN:
                return utils.cast_to_boolean(value)
            return value

        if isinstance(values, (list, tuple)):
            values = [handle_single_value(v) for v in values]  # type: ignore
        else:
            values = handle_single_value(values)
        if is_list_target and not isinstance(values, (tuple, list)):
            values = [values]  # type: ignore
        elif not is_list_target and isinstance(values, (tuple, list)):
            values = values[0] if values else None
        return values

    def external_metadata(self) -> list[ResultSetColumnType]:
        """Returns column information from the external system"""
        raise NotImplementedError()

    def get_query_str(self, query_obj: QueryObjectDict) -> str:
        """Returns a query as a string

        This is used to be displayed to the user so that they can
        understand what is taking place behind the scene"""
        raise NotImplementedError()

    def query(self, query_obj: QueryObjectDict) -> QueryResult:
        """Executes the query and returns a dataframe

        query_obj is a dictionary representing Superset's query interface.
        Should return a ``superset.models.helpers.QueryResult``
        """
        raise NotImplementedError()

    @staticmethod
    def default_query(qry: Query) -> Query:
        return qry

    def get_column(self, column_name: str | None) -> TableColumn | None:
        if not column_name:
            return None
        for col in self.columns:
            if col.column_name == column_name:
                return col
        return None

    @staticmethod
    def get_fk_many_from_list(
        object_list: list[Any],
        fkmany: list[Column],
        fkmany_class: builtins.type[TableColumn | SqlMetric],
        key_attr: str,
    ) -> list[Column]:
        """Update ORM one-to-many list from object list

        Used for syncing metrics and columns using the same code"""

        object_dict = {o.get(key_attr): o for o in object_list}

        # delete fks that have been removed
        fkmany = [o for o in fkmany if getattr(o, key_attr) in object_dict]

        # sync existing fks
        for fk in fkmany:
            obj = object_dict.get(getattr(fk, key_attr))
            if obj:
                for attr in fkmany_class.update_from_object_fields:
                    setattr(fk, attr, obj.get(attr))

        # create new fks
        new_fks = []
        orm_keys = [getattr(o, key_attr) for o in fkmany]
        for obj in object_list:
            key = obj.get(key_attr)
            if key not in orm_keys:
                del obj["id"]
                orm_kwargs = {}
                for k in obj:
                    if k in fkmany_class.update_from_object_fields and k in obj:
                        orm_kwargs[k] = obj[k]
                new_obj = fkmany_class(**orm_kwargs)
                new_fks.append(new_obj)
        fkmany += new_fks
        return fkmany

    def update_from_object(self, obj: dict[str, Any]) -> None:
        """Update datasource from a data structure

        The UI's table editor crafts a complex data structure that
        contains most of the datasource's properties as well as
        an array of metrics and columns objects. This method
        receives the object from the UI and syncs the datasource to
        match it. Since the fields are different for the different
        connectors, the implementation uses ``update_from_object_fields``
        which can be defined for each connector and
        defines which fields should be synced"""
        for attr in self.update_from_object_fields:
            setattr(self, attr, obj.get(attr))

        self.owners = obj.get("owners", [])

        # Syncing metrics
        metrics = (
            self.get_fk_many_from_list(
                obj["metrics"], self.metrics, SqlMetric, "metric_name"
            )
            if "metrics" in obj
            else []
        )
        self.metrics = metrics

        # Syncing columns
        self.columns = (
            self.get_fk_many_from_list(
                obj["columns"], self.columns, TableColumn, "column_name"
            )
            if "columns" in obj
            else []
        )

    def get_extra_cache_keys(
        self, query_obj: QueryObjectDict  # pylint: disable=unused-argument
    ) -> list[Hashable]:
        """If a datasource needs to provide additional keys for calculation of
        cache keys, those can be provided via this method

        :param query_obj: The dict representation of a query object
        :return: list of keys
        """
        return []

    def __hash__(self) -> int:
        return hash(self.uid)

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, BaseDatasource):
            return NotImplemented
        return self.uid == other.uid

    def raise_for_access(self) -> None:
        """
        Raise an exception if the user cannot access the resource.

        :raises SupersetSecurityException: If the user cannot access the resource
        """

        security_manager.raise_for_access(datasource=self)

    @classmethod
    def get_datasource_by_name(
        cls, datasource_name: str, schema: str, database_name: str
    ) -> BaseDatasource | None:
        raise NotImplementedError()


class AnnotationDatasource(BaseDatasource):
    """Dummy object so we can query annotations using 'Viz' objects just like
    regular datasources.
    """

    cache_timeout = 0
    changed_on = None
    type = "annotation"
    column_names = [
        "created_on",
        "changed_on",
        "id",
        "start_dttm",
        "end_dttm",
        "layer_id",
        "short_descr",
        "long_descr",
        "json_metadata",
        "created_by_fk",
        "changed_by_fk",
    ]

    def query(self, query_obj: QueryObjectDict) -> QueryResult:
        error_message = None
        qry = db.session.query(Annotation)
        qry = qry.filter(Annotation.layer_id == query_obj["filter"][0]["val"])
        if query_obj["from_dttm"]:
            qry = qry.filter(Annotation.start_dttm >= query_obj["from_dttm"])
        if query_obj["to_dttm"]:
            qry = qry.filter(Annotation.end_dttm <= query_obj["to_dttm"])
        status = QueryStatus.SUCCESS
        try:
            df = pd.read_sql_query(qry.statement, db.engine)
        except Exception as ex:  # pylint: disable=broad-except
            df = pd.DataFrame()
            status = QueryStatus.FAILED
            logger.exception(ex)
            error_message = error_msg_from_exception(ex)
        return QueryResult(
            status=status,
            df=df,
            duration=timedelta(0),
            query="",
            error_message=error_message,
        )

    def get_query_str(self, query_obj: QueryObjectDict) -> str:
        raise NotImplementedError()

    def values_for_column(self, column_name: str, limit: int = 10000) -> list[Any]:
        raise NotImplementedError()


class TableColumn(AuditMixinNullable, ImportExportMixin, CertificationMixin, Model):
    """ORM object for table columns, each table can have multiple columns"""

    __tablename__ = "table_columns"
    __table_args__ = (UniqueConstraint("table_id", "column_name"),)

    id = Column(Integer, primary_key=True)
    column_name = Column(String(255), nullable=False)
    verbose_name = Column(String(1024))
    is_active = Column(Boolean, default=True)
    type = Column(Text)
    advanced_data_type = Column(String(255))
    groupby = Column(Boolean, default=True)
    filterable = Column(Boolean, default=True)
    description = Column(MediumText())
    table_id = Column(Integer, ForeignKey("tables.id", ondelete="CASCADE"))
    is_dttm = Column(Boolean, default=False)
    expression = Column(MediumText())
    python_date_format = Column(String(255))
    extra = Column(Text)

    table: Mapped["SqlaTable"] = relationship(
        "SqlaTable",
        back_populates="columns",
    )

    export_fields = [
        "table_id",
        "column_name",
        "verbose_name",
        "is_dttm",
        "is_active",
        "type",
        "advanced_data_type",
        "groupby",
        "filterable",
        "expression",
        "description",
        "python_date_format",
        "extra",
    ]

    update_from_object_fields = [s for s in export_fields if s not in ("table_id",)]
    export_parent = "table"

    def __init__(self, **kwargs: Any) -> None:
        """
        Construct a TableColumn object.

        Historically a TableColumn object (from an ORM perspective) was tightly bound to
        a SqlaTable object, however with the introduction of the Query datasource this
        is no longer true, i.e., the SqlaTable relationship is optional.

        Now the TableColumn is either directly associated with the Database object (
        which is unknown to the ORM) or indirectly via the SqlaTable object (courtesy of
        the ORM) depending on the context.
        """

        self._database: Database | None = kwargs.pop("database", None)
        super().__init__(**kwargs)

    @reconstructor
    def init_on_load(self) -> None:
        """
        Construct a TableColumn object when invoked via the SQLAlchemy ORM.
        """

        self._database = None

    def __repr__(self) -> str:
        return str(self.column_name)

    @property
    def is_boolean(self) -> bool:
        """
        Check if the column has a boolean datatype.
        """
        return self.type_generic == GenericDataType.BOOLEAN

    @property
    def is_numeric(self) -> bool:
        """
        Check if the column has a numeric datatype.
        """
        return self.type_generic == GenericDataType.NUMERIC

    @property
    def is_string(self) -> bool:
        """
        Check if the column has a string datatype.
        """
        return self.type_generic == GenericDataType.STRING

    @property
    def is_temporal(self) -> bool:
        """
        Check if the column has a temporal datatype. If column has been set as
        temporal/non-temporal (`is_dttm` is True or False respectively), return that
        value. This usually happens during initial metadata fetching or when a column
        is manually set as temporal (for this `python_date_format` needs to be set).
        """
        if self.is_dttm is not None:
            return self.is_dttm
        return self.type_generic == GenericDataType.TEMPORAL

    @property
    def database(self) -> Database:
        return self.table.database if self.table else self._database

    @property
    def db_engine_spec(self) -> builtins.type[BaseEngineSpec]:
        return self.database.db_engine_spec

    @property
    def db_extra(self) -> dict[str, Any]:
        return self.database.get_extra()

    @property
    def type_generic(self) -> utils.GenericDataType | None:
        if self.is_dttm:
            return GenericDataType.TEMPORAL

        return (
            column_spec.generic_type
            if (
                column_spec := self.db_engine_spec.get_column_spec(
                    self.type,
                    db_extra=self.db_extra,
                )
            )
            else None
        )

    def get_sqla_col(
        self,
        label: str | None = None,
        template_processor: BaseTemplateProcessor | None = None,
    ) -> Column:
        label = label or self.column_name
        db_engine_spec = self.db_engine_spec
        column_spec = db_engine_spec.get_column_spec(self.type, db_extra=self.db_extra)
        type_ = column_spec.sqla_type if column_spec else None
        if expression := self.expression:
            if template_processor:
                expression = template_processor.process_template(expression)
            col = literal_column(expression, type_=type_)
        else:
            col = column(self.column_name, type_=type_)
        col = self.database.make_sqla_column_compatible(col, label)
        return col

    @property
    def datasource(self) -> RelationshipProperty:
        return self.table

    def get_timestamp_expression(
        self,
        time_grain: str | None,
        label: str | None = None,
        template_processor: BaseTemplateProcessor | None = None,
    ) -> TimestampExpression | Label:
        """
        Return a SQLAlchemy Core element representation of self to be used in a query.

        :param time_grain: Optional time grain, e.g. P1Y
        :param label: alias/label that column is expected to have
        :param template_processor: template processor
        :return: A TimeExpression object wrapped in a Label if supported by db
        """
        label = label or utils.DTTM_ALIAS

        pdf = self.python_date_format
        is_epoch = pdf in ("epoch_s", "epoch_ms")
        column_spec = self.db_engine_spec.get_column_spec(
            self.type, db_extra=self.db_extra
        )
        type_ = column_spec.sqla_type if column_spec else DateTime
        if not self.expression and not time_grain and not is_epoch:
            sqla_col = column(self.column_name, type_=type_)
            return self.database.make_sqla_column_compatible(sqla_col, label)
        if expression := self.expression:
            if template_processor:
                expression = template_processor.process_template(expression)
            col = literal_column(expression, type_=type_)
        else:
            col = column(self.column_name, type_=type_)
        time_expr = self.db_engine_spec.get_timestamp_expr(col, pdf, time_grain)
        return self.database.make_sqla_column_compatible(time_expr, label)

    @property
    def data(self) -> dict[str, Any]:
        attrs = (
            "advanced_data_type",
            "certification_details",
            "certified_by",
            "column_name",
            "description",
            "expression",
            "filterable",
            "groupby",
            "id",
            "is_certified",
            "is_dttm",
            "python_date_format",
            "type",
            "type_generic",
            "verbose_name",
            "warning_markdown",
        )

        return {s: getattr(self, s) for s in attrs if hasattr(self, s)}


class SqlMetric(AuditMixinNullable, ImportExportMixin, CertificationMixin, Model):
    """ORM object for metrics, each table can have multiple metrics"""

    __tablename__ = "sql_metrics"
    __table_args__ = (UniqueConstraint("table_id", "metric_name"),)

    id = Column(Integer, primary_key=True)
    metric_name = Column(String(255), nullable=False)
    verbose_name = Column(String(1024))
    metric_type = Column(String(32))
    description = Column(MediumText())
    d3format = Column(String(128))
    currency = Column(String(128))
    warning_text = Column(Text)
    table_id = Column(Integer, ForeignKey("tables.id", ondelete="CASCADE"))
    expression = Column(MediumText(), nullable=False)
    extra = Column(Text)

    table: Mapped["SqlaTable"] = relationship(
        "SqlaTable",
        back_populates="metrics",
    )

    export_fields = [
        "metric_name",
        "verbose_name",
        "metric_type",
        "table_id",
        "expression",
        "description",
        "d3format",
        "currency",
        "extra",
        "warning_text",
    ]
    update_from_object_fields = list(s for s in export_fields if s != "table_id")
    export_parent = "table"

    def __repr__(self) -> str:
        return str(self.metric_name)

    def get_sqla_col(
        self,
        label: str | None = None,
        template_processor: BaseTemplateProcessor | None = None,
    ) -> Column:
        label = label or self.metric_name
        expression = self.expression
        if template_processor:
            expression = template_processor.process_template(expression)

        sqla_col: ColumnClause = literal_column(expression)
        return self.table.database.make_sqla_column_compatible(sqla_col, label)

    @property
    def perm(self) -> str | None:
        return (
            ("{parent_name}.[{obj.metric_name}](id:{obj.id})").format(
                obj=self, parent_name=self.table.full_name
            )
            if self.table
            else None
        )

    def get_perm(self) -> str | None:
        return self.perm

    @property
    def currency_json(self) -> dict[str, str | None] | None:
        try:
            return json.loads(self.currency or "{}") or None
        except (TypeError, JSONDecodeError) as exc:
            logger.error(
                "Unable to load currency json: %r. Leaving empty.", exc, exc_info=True
            )
            return None

    @property
    def data(self) -> dict[str, Any]:
        attrs = (
            "certification_details",
            "certified_by",
            "currency",
            "d3format",
            "description",
            "expression",
            "id",
            "is_certified",
            "metric_name",
            "warning_markdown",
            "warning_text",
            "verbose_name",
        )

        return {s: getattr(self, s) for s in attrs}


sqlatable_user = Table(
    "sqlatable_user",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("user_id", Integer, ForeignKey("ab_user.id", ondelete="CASCADE")),
    Column("table_id", Integer, ForeignKey("tables.id", ondelete="CASCADE")),
)


def _process_sql_expression(
    expression: str | None,
    database_id: int,
    schema: str,
    template_processor: BaseTemplateProcessor | None = None,
) -> str | None:
    if template_processor and expression:
        expression = template_processor.process_template(expression)
    if expression:
        try:
            expression = validate_adhoc_subquery(
                expression,
                database_id,
                schema,
            )
            expression = sanitize_clause(expression)
        except (QueryClauseValidationException, SupersetSecurityException) as ex:
            raise QueryObjectValidationError(ex.message) from ex
    return expression


class SqlaTable(
    Model, BaseDatasource, ExploreMixin
):  # pylint: disable=too-many-public-methods
    """An ORM object for SqlAlchemy table references"""

    type = "table"
    query_language = "sql"
    is_rls_supported = True
    columns: Mapped[list[TableColumn]] = relationship(
        TableColumn,
        back_populates="table",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    metrics: Mapped[list[SqlMetric]] = relationship(
        SqlMetric,
        back_populates="table",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    metric_class = SqlMetric
    column_class = TableColumn
    owner_class = security_manager.user_model

    __tablename__ = "tables"

    # Note this uniqueness constraint is not part of the physical schema, i.e., it does
    # not exist in the migrations, but is required by `import_from_dict` to ensure the
    # correct filters are applied in order to identify uniqueness.
    #
    # The reason it does not physically exist is MySQL, PostgreSQL, etc. have a
    # different interpretation of uniqueness when it comes to NULL which is problematic
    # given the schema is optional.
    __table_args__ = (UniqueConstraint("database_id", "schema", "table_name"),)

    table_name = Column(String(250), nullable=False)
    main_dttm_col = Column(String(250))
    database_id = Column(Integer, ForeignKey("dbs.id"), nullable=False)
    fetch_values_predicate = Column(Text)
    owners = relationship(owner_class, secondary=sqlatable_user, backref="tables")
    database: Database = relationship(
        "Database",
        backref=backref("tables", cascade="all, delete-orphan"),
        foreign_keys=[database_id],
    )
    schema = Column(String(255))
    sql = Column(MediumText())
    is_sqllab_view = Column(Boolean, default=False)
    template_params = Column(Text)
    extra = Column(Text)
    normalize_columns = Column(Boolean, default=False)
    always_filter_main_dttm = Column(Boolean, default=False)

    baselink = "tablemodelview"

    export_fields = [
        "table_name",
        "main_dttm_col",
        "description",
        "default_endpoint",
        "database_id",
        "offset",
        "cache_timeout",
        "schema",
        "sql",
        "params",
        "template_params",
        "filter_select_enabled",
        "fetch_values_predicate",
        "extra",
        "normalize_columns",
        "always_filter_main_dttm",
    ]
    update_from_object_fields = [f for f in export_fields if f != "database_id"]
    export_parent = "database"
    export_children = ["metrics", "columns"]

    sqla_aggregations = {
        "COUNT_DISTINCT": lambda column_name: sa.func.COUNT(sa.distinct(column_name)),
        "COUNT": sa.func.COUNT,
        "SUM": sa.func.SUM,
        "AVG": sa.func.AVG,
        "MIN": sa.func.MIN,
        "MAX": sa.func.MAX,
    }

    _current_facts_mapping: dict[int, list[dict]] = {}
    _current_estimated_facts: dict[int, list[str]] = {}

    @staticmethod
    def _merge_facts_mappings(
        existing_mapping: Optional[list[dict[str, Any]]],
        new_mapping: Optional[list[dict[str, Any]]],
    ) -> list[dict[str, Any]]:
        """Merge two lists of fact mappings keeping the latest formula per fact."""

        combined: list[dict[str, Any]] = []
        index_by_name: dict[str, int] = {}

        for mapping in existing_mapping or []:
            fact_name = mapping.get("fact_name")
            combined.append(mapping)
            if fact_name is not None:
                index_by_name[fact_name] = len(combined) - 1

        for mapping in new_mapping or []:
            fact_name = mapping.get("fact_name")
            if fact_name is not None and fact_name in index_by_name:
                combined[index_by_name[fact_name]] = mapping
            else:
                combined.append(mapping)
                if fact_name is not None:
                    index_by_name[fact_name] = len(combined) - 1

        return combined

    def reset_facts_mapping_state(self) -> None:
        """Reset per-request caches that collect fact mappings."""

        self._facts_mapping = []
        self._estimated_facts = []

        if self.id is not None:
            type(self)._current_facts_mapping[self.id] = []
            type(self)._current_estimated_facts[self.id] = []

    def __repr__(self) -> str:  # pylint: disable=invalid-repr-returned
        return self.name

    @property
    def db_extra(self) -> dict[str, Any]:
        return self.database.get_extra()

    @staticmethod
    def _apply_cte(sql: str, cte: str | None) -> str:
        """
        Append a CTE before the SELECT statement if defined

        :param sql: SELECT statement
        :param cte: CTE statement
        :return:
        """
        if cte:
            sql = f"{cte}\n{sql}"
        return sql

    @property
    def db_engine_spec(self) -> __builtins__.type[BaseEngineSpec]:
        return self.database.db_engine_spec

    @property
    def changed_by_name(self) -> str:
        if not self.changed_by:
            return ""
        return str(self.changed_by)

    @property
    def connection(self) -> str:
        return str(self.database)

    @property
    def description_markeddown(self) -> str:
        return utils.markdown(self.description)

    @property
    def datasource_name(self) -> str:
        return self.table_name

    @property
    def datasource_type(self) -> str:
        return self.type

    @property
    def database_name(self) -> str:
        return self.database.name

    @classmethod
    def get_datasource_by_name(
        cls,
        datasource_name: str,
        schema: str | None,
        database_name: str,
    ) -> SqlaTable | None:
        schema = schema or None
        query = (
            db.session.query(cls)
            .join(Database)
            .filter(cls.table_name == datasource_name)
            .filter(Database.database_name == database_name)
        )
        # Handling schema being '' or None, which is easier to handle
        # in python than in the SQLA query in a multi-dialect way
        for tbl in query.all():
            if schema == (tbl.schema or None):
                return tbl
        return None

    @property
    def link(self) -> Markup:
        name = escape(self.name)
        anchor = f'<a target="_blank" href="{self.explore_url}">{name}</a>'
        return Markup(anchor)

    def get_schema_perm(self) -> str | None:
        """Returns schema permission if present, database one otherwise."""
        return security_manager.get_schema_perm(self.database, self.schema)

    def get_perm(self) -> str:
        """
        Return this dataset permission name
        :return: dataset permission name
        :raises DatasetInvalidPermissionEvaluationException: When database is missing
        """
        if self.database is None:
            raise DatasetInvalidPermissionEvaluationException()
        return f"[{self.database}].[{self.table_name}](id:{self.id})"

    @hybrid_property
    def name(self) -> str:  # pylint: disable=invalid-overridden-method
        return self.schema + "." + self.table_name if self.schema else self.table_name

    @property
    def full_name(self) -> str:
        return utils.get_datasource_full_name(
            self.database, self.table_name, schema=self.schema
        )

    @property
    def dttm_cols(self) -> list[str]:
        l = [c.column_name for c in self.columns if c.is_dttm]
        if self.main_dttm_col and self.main_dttm_col not in l:
            l.append(self.main_dttm_col)
        return l

    @property
    def num_cols(self) -> list[str]:
        return [c.column_name for c in self.columns if c.is_numeric]

    @property
    def any_dttm_col(self) -> str | None:
        cols = self.dttm_cols
        return cols[0] if cols else None

    @property
    def html(self) -> str:
        df = pd.DataFrame((c.column_name, c.type) for c in self.columns)
        df.columns = ["field", "type"]
        return df.to_html(
            index=False,
            classes=("dataframe table table-striped table-bordered " "table-condensed"),
        )

    @property
    def sql_url(self) -> str:
        return self.database.sql_url + "?table_name=" + str(self.table_name)

    def external_metadata(self) -> list[ResultSetColumnType]:
        # todo(yongjie): create a physical table column type in a separate PR
        if self.sql:
            return get_virtual_table_metadata(dataset=self)
        return get_physical_table_metadata(
            database=self.database,
            table_name=self.table_name,
            schema_name=self.schema,
            normalize_columns=self.normalize_columns,
        )

    @property
    def time_column_grains(self) -> dict[str, Any]:
        return {
            "time_columns": self.dttm_cols,
            "time_grains": [grain.name for grain in self.database.grains()],
        }

    @property
    def select_star(self) -> str | None:
        # show_cols and latest_partition set to false to avoid
        # the expensive cost of inspecting the DB
        return self.database.select_star(
            self.table_name, schema=self.schema, show_cols=False, latest_partition=False
        )

    @property
    def health_check_message(self) -> str | None:
        check = config["DATASET_HEALTH_CHECK"]
        return check(self) if check else None

    @property
    def granularity_sqla(self) -> list[tuple[Any, Any]]:
        return utils.choicify(self.dttm_cols)

    @property
    def time_grain_sqla(self) -> list[tuple[Any, Any]]:
        return [(g.duration, g.name) for g in self.database.grains() or []]

    @property
    def data(self) -> dict[str, Any]:
        data_ = super().data
        if self.type == "table":
            data_["granularity_sqla"] = self.granularity_sqla
            data_["time_grain_sqla"] = self.time_grain_sqla
            data_["main_dttm_col"] = self.main_dttm_col
            data_["fetch_values_predicate"] = self.fetch_values_predicate
            data_["template_params"] = self.template_params
            data_["is_sqllab_view"] = self.is_sqllab_view
            data_["health_check_message"] = self.health_check_message
            data_["extra"] = self.extra
            data_["owners"] = self.owners_data
            data_["always_filter_main_dttm"] = self.always_filter_main_dttm
            data_["normalize_columns"] = self.normalize_columns
        return data_

    @property
    def extra_dict(self) -> dict[str, Any]:
        try:
            return json.loads(self.extra)
        except (TypeError, json.JSONDecodeError):
            return {}

    def get_fetch_values_predicate(
        self,
        template_processor: BaseTemplateProcessor | None = None,
    ) -> TextClause:
        fetch_values_predicate = self.fetch_values_predicate
        if template_processor:
            fetch_values_predicate = template_processor.process_template(
                fetch_values_predicate
            )
        try:
            return self.text(fetch_values_predicate)
        except TemplateError as ex:
            raise QueryObjectValidationError(
                _(
                    "Error in jinja expression in fetch values predicate: %(msg)s",
                    msg=ex.message,
                )
            ) from ex

    def mutate_query_from_config(self, sql: str) -> str:
        """Apply config's SQL_QUERY_MUTATOR

        Typically adds comments to the query with context"""
        sql_query_mutator = config["SQL_QUERY_MUTATOR"]
        mutate_after_split = config["MUTATE_AFTER_SPLIT"]
        if sql_query_mutator and not mutate_after_split:
            sql = sql_query_mutator(
                sql,
                security_manager=security_manager,
                database=self.database,
            )
        return sql

    def get_template_processor(self, **kwargs: Any) -> BaseTemplateProcessor:
        return get_template_processor(table=self, database=self.database, **kwargs)

    def get_query_str_extended(
        self,
        query_obj: QueryObjectDict,
        mutate: bool = True,
    ) -> QueryStringExtended:
        # применение кастомной логики создания sql запроса для json датасета. JSON_DATASET
        if self.is_json_dataset: # проверяем, является ли датасет json датасетом
            from superset import db

            # строим формулы для фактов
            selected_metrics = query_obj.get("metrics", [])
            facts_mapping, estimated_candidates = self.get_facts_mapping_for_metrics(selected_metrics)
            
            if facts_mapping:
                merged_mapping = self._merge_facts_mappings(
                    getattr(self, "_facts_mapping", []),
                    facts_mapping,
                )
                self._facts_mapping = merged_mapping
                if self.id is not None:
                    type(self)._current_facts_mapping[self.id] = merged_mapping
            elif not hasattr(self, "_facts_mapping"):
                self._facts_mapping = []
                if self.id is not None:
                    type(self)._current_facts_mapping[self.id] = []

            # сохраняем флаг new_json в классе SqlaTable и в инстансе SqlaTable
            new_json_flag = str(self.json_structure.get("new_json", False)).lower() == "true"

            # инициализируем контекст sql запроса для json датасета (JsonQueryContext)
            ctx = JsonQueryContext(new_json_flag=new_json_flag)
            ctx.estimated_candidates = estimated_candidates
            
            # генерируем кастомныйsql из query_obj
            custom_sql = self._generate_json_dataset_sql(query_obj, ctx) # создаем sql из query_obj

            # получаем флаг необходимости спец символа для базовых фактов
            estimated_facts = estimated_candidates if ctx.is_estimated_context else []

            self._estimated_facts = estimated_facts
            if self.id is not None:
                type(self)._current_estimated_facts[self.id] = estimated_facts
            
            # сохраяем json_dataset 
            original_sql = self.sql

            # перезаписываем query_obj, удаляя selectors
            json_query_obj = self._prepare_json_query_obj(query_obj, ctx)

            with db.session.no_autoflush:
                # используем наш сгенерированный custom_sql как sql виртуального датасета
                # временно перезаписываем sql
                self.sql = custom_sql
                try:
                    # используем привычный пайплайн обработки виртуальных датасетов
                    sqlaq = self.get_sqla_query(**json_query_obj)
                    sql = self.database.compile_sqla_query(sqlaq.sqla_query)
                    sql = self._apply_cte(sql, sqlaq.cte)
                except Exception as ex:
                    from superset.exceptions import QueryObjectValidationError
                    raise QueryObjectValidationError(f"JSON dataset SQL generation failed: {str(ex)}") from ex
                finally:
                    # всегда возвращаем поле sql в json dataset обратно в исходное состояние
                    self.sql = original_sql

            if mutate:
                sql = sqlparse.format(sql, reindent=True)
                sql = self.mutate_query_from_config(sql)

            return QueryStringExtended(
                applied_template_filters=sqlaq.applied_template_filters,
                applied_filter_columns=sqlaq.applied_filter_columns,
                rejected_filter_columns=sqlaq.rejected_filter_columns,
                labels_expected=sqlaq.labels_expected,
                prequeries=sqlaq.prequeries,
                sql=sql,
                )

        sqlaq = self.get_sqla_query(**query_obj)
        sql = self.database.compile_sqla_query(sqlaq.sqla_query)
        sql = self._apply_cte(sql, sqlaq.cte)
        sql = sqlparse.format(sql, reindent=True)
        if mutate:
            sql = self.mutate_query_from_config(sql)
        return QueryStringExtended(
            applied_template_filters=sqlaq.applied_template_filters,
            applied_filter_columns=sqlaq.applied_filter_columns,
            rejected_filter_columns=sqlaq.rejected_filter_columns,
            labels_expected=sqlaq.labels_expected,
            prequeries=sqlaq.prequeries,
            sql=sql,
        )

    def _prepare_json_query_obj(self, query_obj: QueryObjectDict, ctx: JsonQueryContext) -> QueryObjectDict:
        """
        Rewrite query_obj to remove selectors and add base facts and columns
        """

        # перезаписываем query_obj, удаляя selectors
        json_query_obj = copy.deepcopy(query_obj)
        json_query_obj['selectors'] = []

        if ctx.base_fact_columns:
            base_fact_metrics = []
            for fact_name in ctx.base_fact_columns:
                base_fact_metrics.append({
                    "expressionType": "SQL",
                    "sqlExpression": f"SUM({fact_name})",
                    "label": fact_name,
                    "hasCustomLabel": True,
                    "aggregate": "SUM"
                })

            # добавляем базовые факты в query_obj
            existing_metrics = json_query_obj.get('metrics', [])
            json_query_obj['metrics'] = base_fact_metrics + existing_metrics

        # _columns_data_names - колонки из json датасета: json_structure.get('Columns', [])
        if ctx.columns_data_names:
            # колонки, выбранные в чарте
            existing_columns = json_query_obj.get('columns', [])         
            
            for col_name in ctx.columns_data_names:
                if col_name not in existing_columns:
                    existing_columns.append(col_name)
            json_query_obj['columns'] = existing_columns

        return json_query_obj
    
    @classmethod
    def get_facts_mapping_for_metrics(cls, selected_metrics: list) -> tuple[list[dict], list[str]]: #JSON_DATASET
        """Get fact formulas straight from the DB.

        Намеренно без процесс-локального кеша: формулы фактов участвуют в ключе
        кеша результата чарта (см. QueryObject.cache_key). Если кешировать их в
        памяти процесса, web- и celery-воркеры могут разойтись в том, какую
        формулу подмешивать в ключ (старая в памяти vs свежая в БД), из-за чего
        async-результат пишется под одним ключом, а читается под другим
        (CacheLoadError / 422). Чтение из БД дёшево (IN по ext_code) и делает
        ключ одинаковым во всех процессах сразу после заведения/правки факта,
        без рестарта.
        """

        if not selected_metrics:
            return [], []

        metric_names = []
        for fact in selected_metrics:
            column_name = fact.get("column", {}).get("column_name")
            if column_name:
                metric_names.append(column_name)

        if not metric_names:
            return [], []

        repo = BiFactRepository()
        fact_formulas_list = repo.get_facts_estimation_data_by_ext_codes(metric_names)

        facts_mapping = []
        estimated_candidates = []

        for fact in fact_formulas_list:
            formula = fact.calc_rule_sql_parsed if fact else None
            facts_mapping.append({
                "fact_name": fact.ext_code,
                "fact_formula": formula
            })
            if fact.show_estimation_mark:
                estimated_candidates.append(fact.ext_code)

        return facts_mapping, estimated_candidates
    
    @classmethod
    def clear_facts_mapping_cache(cls): #JSON_DATASET
        """Clear cache when facts are updated"""
        cls._current_facts_mapping.clear()

        session_identity_map = getattr(db.session, "identity_map", {})
        for instance in session_identity_map.values():
            if isinstance(instance, cls):
                if hasattr(instance, "_facts_mapping"):
                    instance._facts_mapping = []
    
    def get_query_str(self, query_obj: QueryObjectDict) -> str:
        query_str_ext = self.get_query_str_extended(query_obj)
        all_queries = query_str_ext.prequeries + [query_str_ext.sql]
        return ";\n\n".join(all_queries) + ";"

    def get_sqla_table(self) -> TableClause:
        tbl = table(self.table_name)
        if self.schema:
            tbl.schema = self.schema
        return tbl

    def get_from_clause(
        self, template_processor: BaseTemplateProcessor | None = None
    ) -> tuple[TableClause | Alias, str | None]:
        """
        Return where to select the columns and metrics from. Either a physical table
        or a virtual table with it's own subquery. If the FROM is referencing a
        CTE, the CTE is returned as the second value in the return tuple.
        """
        if not self.is_virtual:
            return self.get_sqla_table(), None

        from_sql = self.get_rendered_sql(template_processor)
        parsed_query = ParsedQuery(from_sql, engine=self.db_engine_spec.engine)
        if not (
            parsed_query.is_unknown()
            or self.db_engine_spec.is_readonly_query(parsed_query)
        ):
            raise QueryObjectValidationError(
                _("Virtual dataset query must be read-only")
            )

        cte = self.db_engine_spec.get_cte_query(from_sql)
        from_clause = (
            table(self.db_engine_spec.cte_alias)
            if cte
            else TextAsFrom(self.text(from_sql), []).alias(VIRTUAL_TABLE_ALIAS)
        )

        return from_clause, cte

    def get_rendered_sql(
        self, template_processor: BaseTemplateProcessor | None = None
    ) -> str:
        """
        Render sql with template engine (Jinja).
        """

        sql = self.sql
        if template_processor:
            try:
                sql = template_processor.process_template(sql)
            except TemplateError as ex:
                raise QueryObjectValidationError(
                    _(
                        "Error while rendering virtual dataset query: %(msg)s",
                        msg=ex.message,
                    )
                ) from ex

        # убрать форматирование sql только для json датасета
        if not self.is_json_dataset:
            sql = sqlparse.format(sql.strip("\t\r\n; "), strip_comments=True)
        if not sql:
            raise QueryObjectValidationError(_("Virtual dataset query cannot be empty"))
        if len(sqlparse.split(sql)) > 1:
            raise QueryObjectValidationError(
                _("Virtual dataset query cannot consist of multiple statements")
            )
        return sql

    def adhoc_metric_to_sqla(
        self,
        metric: AdhocMetric,
        columns_by_name: dict[str, TableColumn],
        template_processor: BaseTemplateProcessor | None = None,
    ) -> ColumnElement:
        """
        Turn an adhoc metric into a sqlalchemy column.

        :param dict metric: Adhoc metric definition
        :param dict columns_by_name: Columns for the current table
        :param template_processor: template_processor instance
        :returns: The metric defined as a sqlalchemy column
        :rtype: sqlalchemy.sql.column
        """
        expression_type = metric.get("expressionType")
        label = utils.get_metric_name(metric)

        if expression_type == utils.AdhocMetricExpressionType.SIMPLE:
            metric_column = metric.get("column") or {}
            column_name = cast(str, metric_column.get("column_name"))
            table_column: TableColumn | None = columns_by_name.get(column_name)
            if table_column:
                sqla_column = table_column.get_sqla_col(
                    template_processor=template_processor
                )
            else:
                sqla_column = column(column_name)
            sqla_metric = self.sqla_aggregations[metric["aggregate"]](sqla_column)
        elif expression_type == utils.AdhocMetricExpressionType.SQL:
            expression = _process_sql_expression(
                expression=metric["sqlExpression"],
                database_id=self.database_id,
                schema=self.schema,
                template_processor=template_processor,
            )
            sqla_metric = literal_column(expression)
        else:
            raise QueryObjectValidationError("Adhoc metric expressionType is invalid")

        return self.make_sqla_column_compatible(sqla_metric, label)

    def adhoc_column_to_sqla(  # pylint: disable=too-many-locals
        self,
        col: AdhocColumn,
        force_type_check: bool = False,
        template_processor: BaseTemplateProcessor | None = None,
    ) -> ColumnElement:
        """
        Turn an adhoc column into a sqlalchemy column.

        :param col: Adhoc column definition
        :param force_type_check: Should the column type be checked in the db.
               This is needed to validate if a filter with an adhoc column
               is applicable.
        :param template_processor: template_processor instance
        :returns: The metric defined as a sqlalchemy column
        :rtype: sqlalchemy.sql.column
        """
        label = utils.get_column_name(col)
        expression = _process_sql_expression(
            expression=col["sqlExpression"],
            database_id=self.database_id,
            schema=self.schema,
            template_processor=template_processor,
        )
        time_grain = col.get("timeGrain")
        has_timegrain = col.get("columnType") == "BASE_AXIS" and time_grain
        is_dttm = False
        pdf = None
        if col_in_metadata := self.get_column(expression):
            sqla_column = col_in_metadata.get_sqla_col(
                template_processor=template_processor
            )
            is_dttm = col_in_metadata.is_temporal
            pdf = col_in_metadata.python_date_format
        else:
            sqla_column = literal_column(expression)
            if has_timegrain or force_type_check:
                try:
                    # probe adhoc column type
                    tbl, _ = self.get_from_clause(template_processor)
                    qry = sa.select([sqla_column]).limit(1).select_from(tbl)
                    sql = self.database.compile_sqla_query(qry)
                    col_desc = get_columns_description(self.database, self.schema, sql)
                    if not col_desc:
                        raise SupersetGenericDBErrorException("Column not found")
                    is_dttm = col_desc[0]["is_dttm"]  # type: ignore
                except SupersetGenericDBErrorException as ex:
                    raise ColumnNotFoundException(message=str(ex)) from ex

        if is_dttm and has_timegrain:
            sqla_column = self.db_engine_spec.get_timestamp_expr(
                col=sqla_column,
                pdf=pdf,
                time_grain=time_grain,
            )
        return self.make_sqla_column_compatible(sqla_column, label)

    def make_orderby_compatible(
        self, select_exprs: list[ColumnElement], orderby_exprs: list[ColumnElement]
    ) -> None:
        """
        If needed, make sure aliases for selected columns are not used in
        `ORDER BY`.

        In some databases (e.g. Presto), `ORDER BY` clause is not able to
        automatically pick the source column if a `SELECT` clause alias is named
        the same as a source column. In this case, we update the SELECT alias to
        another name to avoid the conflict.
        """
        if self.db_engine_spec.allows_alias_to_source_column:
            return

        def is_alias_used_in_orderby(col: ColumnElement) -> bool:
            if not isinstance(col, Label):
                return False
            regexp = re.compile(f"\\(.*\\b{re.escape(col.name)}\\b.*\\)", re.IGNORECASE)
            return any(regexp.search(str(x)) for x in orderby_exprs)

        # Iterate through selected columns, if column alias appears in orderby
        # use another `alias`. The final output columns will still use the
        # original names, because they are updated by `labels_expected` after
        # querying.
        for col in select_exprs:
            if is_alias_used_in_orderby(col):
                col.name = f"{col.name}__"

    def get_sqla_row_level_filters(
        self,
        template_processor: BaseTemplateProcessor,
    ) -> list[TextClause]:
        """
        Return the appropriate row level security filters for this table and the
        current user. A custom username can be passed when the user is not present in the
        Flask global namespace.

        :param template_processor: The template processor to apply to the filters.
        :returns: A list of SQL clauses to be ANDed together.
        """
        all_filters: list[TextClause] = []
        filter_groups: dict[int | str, list[TextClause]] = defaultdict(list)
        try:
            for filter_ in security_manager.get_rls_filters(self):
                clause = self.text(
                    f"({template_processor.process_template(filter_.clause)})"
                )
                if filter_.group_key:
                    filter_groups[filter_.group_key].append(clause)
                else:
                    all_filters.append(clause)

            if is_feature_enabled("EMBEDDED_SUPERSET"):
                for rule in security_manager.get_guest_rls_filters(self):
                    clause = self.text(
                        f"({template_processor.process_template(rule['clause'])})"
                    )
                    all_filters.append(clause)

            grouped_filters = [or_(*clauses) for clauses in filter_groups.values()]
            all_filters.extend(grouped_filters)
            return all_filters
        except TemplateError as ex:
            raise QueryObjectValidationError(
                _(
                    "Error in jinja expression in RLS filters: %(msg)s",
                    msg=ex.message,
                )
            ) from ex

    def text(self, clause: str) -> TextClause:
        return self.db_engine_spec.get_text_clause(clause)

    def _get_series_orderby(
        self,
        series_limit_metric: Metric,
        metrics_by_name: dict[str, SqlMetric],
        columns_by_name: dict[str, TableColumn],
        template_processor: BaseTemplateProcessor | None = None,
    ) -> Column:
        if utils.is_adhoc_metric(series_limit_metric):
            assert isinstance(series_limit_metric, dict)
            ob = self.adhoc_metric_to_sqla(series_limit_metric, columns_by_name)
        elif (
            isinstance(series_limit_metric, str)
            and series_limit_metric in metrics_by_name
        ):
            ob = metrics_by_name[series_limit_metric].get_sqla_col(
                template_processor=template_processor
            )
        else:
            raise QueryObjectValidationError(
                _("Metric '%(metric)s' does not exist", metric=series_limit_metric)
            )
        return ob

    def _normalize_prequery_result_type(
        self,
        row: pd.Series,
        dimension: str,
        columns_by_name: dict[str, TableColumn],
    ) -> str | int | float | bool | Text:
        """
        Convert a prequery result type to its equivalent Python type.

        Some databases like Druid will return timestamps as strings, but do not perform
        automatic casting when comparing these strings to a timestamp. For cases like
        this we convert the value via the appropriate SQL transform.

        :param row: A prequery record
        :param dimension: The dimension name
        :param columns_by_name: The mapping of columns by name
        :return: equivalent primitive python type
        """

        value = row[dimension]

        if isinstance(value, np.generic):
            value = value.item()

        column_ = columns_by_name[dimension]
        db_extra: dict[str, Any] = self.database.get_extra()

        if column_.type and column_.is_temporal and isinstance(value, str):
            sql = self.db_engine_spec.convert_dttm(
                column_.type, dateutil.parser.parse(value), db_extra=db_extra
            )

            if sql:
                value = self.text(sql)

        return value

    def _get_top_groups(
        self,
        df: pd.DataFrame,
        dimensions: list[str],
        groupby_exprs: dict[str, Any],
        columns_by_name: dict[str, TableColumn],
    ) -> ColumnElement:
        groups = []
        for _unused, row in df.iterrows():
            group = []
            for dimension in dimensions:
                value = self._normalize_prequery_result_type(
                    row,
                    dimension,
                    columns_by_name,
                )

                group.append(groupby_exprs[dimension] == value)
            groups.append(and_(*group))

        return or_(*groups)

    def query(self, query_obj: QueryObjectDict) -> QueryResult:
        qry_start_dttm = datetime.now()
        from superset import utils

        if self.is_json_dataset:
            if not hasattr(self, '_virtual_table_data') or len(getattr(self, '_virtual_table_data', [])) == 0:
                self._period_list = []
                self._comparison_period_list = []
                self._period_type_annotation_flags = []
            elif not hasattr(self, '_period_list'):
                self._period_list = []
            if not hasattr(self, '_comparison_period_list'):
                self._comparison_period_list = []
            if not hasattr(self, '_period_type_annotation_flags'):
                self._period_type_annotation_flags = []
        
        # Создаем сессию для временных таблиц заранее, если это JSON датасет
        # Сессия будет использоваться для создания таблиц, выполнения SQL и удаления
        conn_context = None
        conn = None
        cursor = None
        
        if self.is_json_dataset:
            conn_context = self.database.get_raw_connection(schema=self.schema)
            conn = conn_context.__enter__()
            cursor = conn.cursor()
        
        try:
            query_str_ext = self.get_query_str_extended(query_obj, mutate=False)
            sql = query_str_ext.sql
        except Exception:
            # Закрываем соединение при ошибке
            if conn_context is not None:
                try:
                    conn_context.__exit__(None, None, None)
                except Exception:
                    pass
            raise
        status = QueryStatus.SUCCESS
        errors = None
        error_message = None

        def assign_column_label(df: pd.DataFrame) -> pd.DataFrame | None:
            """
            Some engines change the case or generate bespoke column names, either by
            default or due to lack of support for aliasing. This function ensures that
            the column names in the DataFrame correspond to what is expected by
            the viz components.

            Sometimes a query may also contain only order by columns that are not used
            as metrics or groupby columns, but need to present in the SQL `select`,
            filtering by `labels_expected` make sure we only return columns users want.

            :param df: Original DataFrame returned by the engine
            :return: Mutated DataFrame
            """
            labels_expected = query_str_ext.labels_expected

            if df is not None and not df.empty:
                if len(df.columns) < len(labels_expected):
                    raise QueryObjectValidationError(
                        _("Db engine did not return all queried columns")
                    )
                if len(df.columns) > len(labels_expected):
                    df = df.iloc[:, 0 : len(labels_expected)]
                
                df.columns = labels_expected
        
            return df

        # Получаем информацию о временных таблицах, если есть
        temp_tables_info = getattr(self, '_temp_tables_info', {})
        temp_tables_created = []
        start_time = time.perf_counter()
        
        try:
            # Если есть временные таблицы, создаем их в той же сессии перед выполнением SQL
            if temp_tables_info and self.is_json_dataset and conn is not None and cursor is not None:
                # Создаем временные таблицы и заполняем их данными
                for table_name, table_info in temp_tables_info.items():
                    # Получаем информацию о временной таблице
                    ddl = table_info.get('ddl')
                    rows_data = table_info.get('rows', [])
                    values = table_info.get('values', [])
                    
                    # Если есть DDL и данные, то создаем временную таблицу
                    if ddl and rows_data:
                        # Создаем временную таблицу (TEMPORARY TABLE автоматически удаляется при закрытии сессии)
                        # Таблица создается при передаче базовых продуктов в JSON датасет
                        create_sql = f"CREATE TEMPORARY TABLE {table_name} ({ddl}) ENGINE = Memory"
                        self.db_engine_spec.execute(cursor, create_sql)
                        cursor.fetchall()
                        temp_tables_created.append(table_name)

                        # Получаем имена колонок
                        col_names = table_info.get("col_names") or ", ".join(c.strip().split()[0] for c in ddl.split(","))

                        # Преобразуем значения в строки
                        def _ch_val(v) -> str:
                            if v is None:
                                return "NULL"
                            if isinstance(v, (int, float)):
                                return str(v)
                            if isinstance(v, str):
                                return "'" + v.replace("'", "''") + "'"
                            if isinstance(v, (list, tuple)):
                                inner = ", ".join(_ch_val(x) for x in v)
                                return f"[{inner}]" if isinstance(v, list) else f"({inner})"
                            return "'" + str(v).replace("'", "''") + "'"
                        
                        # Вставляем значения батчами
                        offset = 0
                        while offset < len(rows_data):
                            chunk = rows_data[offset:offset + TEMP_TABLE_BATCH_SIZE]
                            rows_sql = ", ".join(
                                "(" + ", ".join(_ch_val(cell) for cell in row) + ")"
                                for row in chunk
                            )
                            insert_sql = f"INSERT INTO {table_name} ({col_names}) VALUES {rows_sql}"
                            self.db_engine_spec.execute(cursor, insert_sql)
                            cursor.fetchall()
                            offset += TEMP_TABLE_BATCH_SIZE

                    elif values:
                        # Создаем временную таблицу (TEMPORARY TABLE автоматически удаляется при закрытии сессии)
                        # Таблица создается при передаче большого количества продуктовых тегов в JSON датасет
                        create_sql = f"CREATE TEMPORARY TABLE {table_name} (value String) ENGINE = Memory"
                        self.db_engine_spec.execute(cursor, create_sql)
                        cursor.fetchall()
                        temp_tables_created.append(table_name)
                        
                        # Вставляем значения батчами
                        offset = 0
                        while offset < len(values):
                            chunk = values[offset:offset + TEMP_TABLE_BATCH_SIZE]
                            values_str = ', '.join([f"('{str(v).replace(chr(39), chr(39)+chr(39))}')" for v in chunk])
                            insert_sql = f"INSERT INTO {table_name} (value) VALUES {values_str}"
                            self.db_engine_spec.execute(cursor, insert_sql)
                            cursor.fetchall()
                            offset += TEMP_TABLE_BATCH_SIZE
                    else:
                        continue
                
                # Выполняем основной SQL запрос в той же сессии
                # Разбиваем SQL на отдельные запросы если нужно
                sqls = self.db_engine_spec.parse_sql(sql)
                for sql_ in sqls[:-1]:
                    self.db_engine_spec.execute(cursor, sql_)
                    cursor.fetchall()
                
                # Выполняем последний запрос и получаем данные
                self.db_engine_spec.execute(cursor, sqls[-1])
                data = self.db_engine_spec.fetch_data(cursor)
                from superset.connectors.sqla.utils import SupersetResultSet
                result_set = SupersetResultSet(data, cursor.description, self.db_engine_spec)
                df = result_set.to_pandas_df()
                
                # Применяем mutator если есть
                if assign_column_label:
                    df = assign_column_label(df)
                
                # Обработка типов данных как в get_df
                import numpy
                def needs_conversion(df_series: pd.Series) -> bool:
                    return (
                        not df_series.empty
                        and isinstance(df_series, pd.Series)
                        and isinstance(df_series[0], (list, dict))
                    )
                for col, coltype in df.dtypes.to_dict().items():
                    if coltype == numpy.object_ and needs_conversion(df[col]):
                        df[col] = df[col].apply(json_dumps_w_dates)
            else:
                # Обычное выполнение без временных таблиц
                df = self.database.get_df(sql, self.schema, mutator=assign_column_label)

        except Exception as ex:  # pylint: disable=broad-except
            df = pd.DataFrame()
            status = QueryStatus.FAILED
            logger.warning(
                "Query %s on schema %s failed", sql, self.schema, exc_info=True
            )
            db_engine_spec = self.db_engine_spec
            errors = [
                dataclasses.asdict(error) for error in db_engine_spec.extract_errors(ex)
            ]
            error_message = error_msg_from_exception(ex)
        finally:
            # TEMPORARY TABLE автоматически удаляется при закрытии сессии,
            # но явное удаление гарантирует очистку даже при ошибках
            if temp_tables_created and cursor is not None:
                try:
                    for table_name in temp_tables_created:
                        try:
                            drop_sql = f"DROP TABLE IF EXISTS {table_name}"
                            self.db_engine_spec.execute(cursor, drop_sql)
                            cursor.fetchall()
                        except Exception as cleanup_ex:
                            logger.warning("Cleanup of temp table %s failed: %s", table_name, cleanup_ex)
                except Exception as cleanup_ex:
                    logger.warning("Failed to cleanup temp tables: %s", cleanup_ex)
            
            # Закрываем соединение (TEMPORARY TABLE автоматически удалится при закрытии сессии)
            if conn_context is not None:
                try:
                    conn_context.__exit__(None, None, None)
                except Exception:
                    pass
            
            # Очищаем информацию о временных таблицах
            if hasattr(self, '_temp_tables_info'):
                delattr(self, '_temp_tables_info')

        # сохраняем df до post-processing для передачи фронту
        if self.is_json_dataset:
            new_json_flag = str(self.json_structure.get("new_json", False)).lower() == "true"
            if new_json_flag and df is not None and not df.empty:
                # инициализируем _virtual_table_data и _virtual_table_colnames, если они не существуют
                if not hasattr(self, '_virtual_table_data'):
                    self._virtual_table_data = []
                    self._virtual_table_colnames = []

                current_idx = len(self._virtual_table_data)
                period_list = (
                    self._period_list[current_idx]
                    if hasattr(self, "_period_list") and current_idx < len(self._period_list)
                    else []
                )
                comparison_period_list = (
                    self._comparison_period_list[current_idx]
                    if hasattr(self, "_comparison_period_list")
                    and current_idx < len(self._comparison_period_list)
                    else []
                )

                df_virtual = df.copy()
                should_annotate_period_type = (
                    hasattr(self, "_period_type_annotation_flags")
                    and current_idx < len(self._period_type_annotation_flags)
                    and self._period_type_annotation_flags[current_idx]
                )
                if should_annotate_period_type:
                    df_virtual = self._annotate_virtual_table_period_type(
                        df_virtual,
                        period_list,
                        comparison_period_list,
                    )

                # добавляем df и его колонки в _virtual_table_data и _virtual_table_colnames
                self._virtual_table_data.append(df_virtual.to_dict('records'))
                self._virtual_table_colnames.append(df_virtual.columns.tolist())

        
        # используем df_virtual для json датасета, иначе используем df
        df = df_virtual if 'df_virtual' in locals() else df
        
        return QueryResult(
            applied_template_filters=query_str_ext.applied_template_filters,
            applied_filter_columns=query_str_ext.applied_filter_columns,
            rejected_filter_columns=query_str_ext.rejected_filter_columns,
            status=status,
            df=df,
            duration=datetime.now() - qry_start_dttm,
            query=sql,
            errors=errors,
            error_message=error_message,
        )

    def get_sqla_table_object(self) -> Table:
        return self.database.get_table(self.table_name, schema=self.schema)

    def fetch_metadata(self, commit: bool = True) -> MetadataResult:
        """
        Fetches the metadata for the table and merges it in

        :param commit: should the changes be committed or not.
        :return: Tuple with lists of added, removed and modified column names.
        """
        new_columns = self.external_metadata()
        metrics = [
            SqlMetric(**metric)
            for metric in self.database.get_metrics(self.table_name, self.schema)
        ]
        any_date_col = None
        db_engine_spec = self.db_engine_spec

        # If no `self.id`, then this is a new table, no need to fetch columns
        # from db.  Passing in `self.id` to query will actually automatically
        # generate a new id, which can be tricky during certain transactions.
        old_columns = (
            (
                db.session.query(TableColumn)
                .filter(TableColumn.table_id == self.id)
                .all()
            )
            if self.id
            else self.columns
        )

        old_columns_by_name: dict[str, TableColumn] = {
            col.column_name: col for col in old_columns
        }
        results = MetadataResult(
            removed=[
                col
                for col in old_columns_by_name
                if col not in {col["column_name"] for col in new_columns}
            ]
        )

        # clear old columns before adding modified columns back
        columns = []
        for col in new_columns:
            old_column = old_columns_by_name.pop(col["column_name"], None)
            if not old_column:
                results.added.append(col["column_name"])
                new_column = TableColumn(
                    column_name=col["column_name"],
                    type=col["type"],
                    table=self,
                )
                new_column.is_dttm = new_column.is_temporal
                db_engine_spec.alter_new_orm_column(new_column)
            else:
                new_column = old_column
                if new_column.type != col["type"]:
                    results.modified.append(col["column_name"])
                new_column.type = col["type"]
                new_column.expression = ""
            new_column.groupby = True
            new_column.filterable = True
            columns.append(new_column)
            if not any_date_col and new_column.is_temporal:
                any_date_col = col["column_name"]

        # add back calculated (virtual) columns
        columns.extend([col for col in old_columns if col.expression])
        self.columns = columns

        if not self.main_dttm_col:
            self.main_dttm_col = any_date_col
        self.add_missing_metrics(metrics)

        # Apply config supplied mutations.
        config["SQLA_TABLE_MUTATOR"](self)

        db.session.merge(self)
        if commit:
            db.session.commit()
        return results

    @classmethod
    def query_datasources_by_name(
        cls,
        database: Database,
        datasource_name: str,
        schema: str | None = None,
    ) -> list[SqlaTable]:
        query = (
            db.session.query(cls)
            .filter_by(database_id=database.id)
            .filter_by(table_name=datasource_name)
        )
        if schema:
            query = query.filter_by(schema=schema)
        return query.all()

    @classmethod
    def query_datasources_by_permissions(  # pylint: disable=invalid-name
        cls,
        database: Database,
        permissions: set[str],
        schema_perms: set[str],
    ) -> list[SqlaTable]:
        # TODO(hughhhh): add unit test
        return (
            db.session.query(cls)
            .filter_by(database_id=database.id)
            .filter(
                or_(
                    SqlaTable.perm.in_(permissions),
                    SqlaTable.schema_perm.in_(schema_perms),
                )
            )
            .all()
        )

    @classmethod
    def get_eager_sqlatable_datasource(cls, datasource_id: int) -> SqlaTable:
        """Returns SqlaTable with columns and metrics."""
        return (
            db.session.query(cls)
            .options(
                sa.orm.subqueryload(cls.columns),
                sa.orm.subqueryload(cls.metrics),
            )
            .filter_by(id=datasource_id)
            .one()
        )

    @classmethod
    def get_all_datasources(cls) -> list[SqlaTable]:
        qry = db.session.query(cls)
        qry = cls.default_query(qry)
        return qry.all()

    @staticmethod
    def default_query(qry: Query) -> Query:
        return qry.filter_by(is_sqllab_view=False)

    def has_extra_cache_key_calls(self, query_obj: QueryObjectDict) -> bool:
        """
        Detects the presence of calls to `ExtraCache` methods in items in query_obj that
        can be templated. If any are present, the query must be evaluated to extract
        additional keys for the cache key. This method is needed to avoid executing the
        template code unnecessarily, as it may contain expensive calls, e.g. to extract
        the latest partition of a database.

        :param query_obj: query object to analyze
        :return: True if there are call(s) to an `ExtraCache` method, False otherwise
        """
        templatable_statements: list[str] = []
        if self.sql:
            templatable_statements.append(self.sql)
        if self.fetch_values_predicate:
            templatable_statements.append(self.fetch_values_predicate)
        extras = query_obj.get("extras", {})
        if "where" in extras:
            templatable_statements.append(extras["where"])
        if "having" in extras:
            templatable_statements.append(extras["having"])
        if self.is_rls_supported:
            templatable_statements += [
                f.clause for f in security_manager.get_rls_filters(self)
            ]
        for statement in templatable_statements:
            if ExtraCache.regex.search(statement):
                return True
        return False

    def get_extra_cache_keys(self, query_obj: QueryObjectDict) -> list[Hashable]:
        """
        The cache key of a SqlaTable needs to consider any keys added by the parent
        class and any keys added via `ExtraCache`.

        :param query_obj: query object to analyze
        :return: The extra cache keys
        """
        extra_cache_keys = super().get_extra_cache_keys(query_obj)
        if self.has_extra_cache_key_calls(query_obj):
            sqla_query = self.get_sqla_query(**query_obj)
            extra_cache_keys += sqla_query.extra_cache_keys
        
        # расширение ключа кэширования состоянием кастомных продуктов
        if getattr(self, "is_json_dataset", False):
            custom_products_version = self._get_custom_products_version(query_obj)
            if custom_products_version:
                extra_cache_keys.append(custom_products_version)
        
        return extra_cache_keys

    @property
    def quote_identifier(self) -> Callable[[str], str]:
        return self.database.quote_identifier

    @staticmethod
    def before_update(
        mapper: Mapper,
        connection: Connection,
        target: SqlaTable,
    ) -> None:
        """
        Note this listener is called when any fields are being updated

        :param mapper: The table mapper
        :param connection: The DB-API connection
        :param target: The mapped instance being persisted
        :raises Exception: If the target table is not unique
        """
        target.load_database()
        security_manager.dataset_before_update(mapper, connection, target)

    @staticmethod
    def update_column(  # pylint: disable=unused-argument
        mapper: Mapper, connection: Connection, target: SqlMetric | TableColumn
    ) -> None:
        """
        :param mapper: Unused.
        :param connection: Unused.
        :param target: The metric or column that was updated.
        """
        session = inspect(target).session  # pylint: disable=disallowed-name

        # Forces an update to the table's changed_on value when a metric or column on the
        # table is updated. This busts the cache key for all charts that use the table.
        session.execute(update(SqlaTable).where(SqlaTable.id == target.table.id))

    @staticmethod
    def after_insert(
        mapper: Mapper,
        connection: Connection,
        target: SqlaTable,
    ) -> None:
        """
        Update dataset permissions after insert
        """
        target.load_database()
        security_manager.dataset_after_insert(mapper, connection, target)

    @staticmethod
    def after_delete(
        mapper: Mapper,
        connection: Connection,
        sqla_table: SqlaTable,
    ) -> None:
        """
        Update dataset permissions after delete
        """
        security_manager.dataset_after_delete(mapper, connection, sqla_table)

    def load_database(self: SqlaTable) -> None:
        # somehow the database attribute is not loaded on access
        if self.database_id and (
            not self.database or self.database.id != self.database_id
        ):
            session = inspect(self).session  # pylint: disable=disallowed-name
            self.database = session.query(Database).filter_by(id=self.database_id).one()
    
    def _generate_json_dataset_sql(self, query_obj: QueryObjectDict, ctx: JsonQueryContext) -> str: # JSON_DATASET
        """
        Build SQL for a JSON dataset chart.

        Inputs:
        - query_obj: includes selectors, metrics and rls_restriction

        Steps:
        - Parse selectors via _parse_selectors (lists of values + is_dashboard, rls)
        - Delegate to _build_final_sql with selector_data and JSON structure

        Output:
        - A SQL string that becomes the virtual dataset SQL used by the chart pipeline
        """

        # инициализируем переменную с временными таблицами для запроса.
        self._temp_tables_info = {}

        # получаем базовые факты из выбранных метрик
        resolver = BaseFactResolver()
        BASE_FACTS_LIST = resolver.get_base_facts_from_metrics(query_obj)

        # получаем данные из выбранных селекторов
        selector_data = self._parse_selectors(query_obj, ctx)
        
        ctx.is_estimated_context = selector_data["is_estimated_context"]

        period_list = selector_data.get("period_list", [])
        comparison_period_list = selector_data.get("comparison_period_list", [])
        comparison_period_prev_list = selector_data.get("comparison_period_prev_list", [])

        if not hasattr(self, '_virtual_table_data') or len(getattr(self, '_virtual_table_data', [])) == 0:
            self._period_list = []
            self._comparison_period_list = []
            self._period_type_annotation_flags = []
        elif not hasattr(self, '_period_list'):
            self._period_list = []
        if not hasattr(self, '_comparison_period_list'):
            self._comparison_period_list = []
        if not hasattr(self, '_comparison_period_prev_list'):
            self._comparison_period_prev_list = []
        if not hasattr(self, '_period_type_annotation_flags'):
            self._period_type_annotation_flags = []

        self._period_list.append(period_list if period_list else [])
        self._comparison_period_list.append(comparison_period_list if comparison_period_list else [])
        self._comparison_period_prev_list.append(comparison_period_prev_list if comparison_period_prev_list else [])
        comparison_period_mode = selector_data.get("comparison_period_mode")
        enable_period_type_annotation = (
            comparison_period_mode == COMPARISON_PERIOD_TYPES['PREVIOUS']['value']
            and not selector_data.get("group_by_period", False)
        )
        self._period_type_annotation_flags.append(enable_period_type_annotation)
        
        # проверка на необходимость добавления селекторов на дашборд
        if selector_data["is_dashboard"]:
            has_products = (
                selector_data["selected_products"] or 
                selector_data["basic_selected_products"] or
                selector_data["custom_selected_products"]
            )
            has_markets = (
                selector_data["selected_markets"]
            )
            if not has_products or not has_markets:
                raise ValueError(f"Селектор Продукта или Рынка не выбран. Пожалуйста, добавьте его на дашборд.")
            if not selector_data["period_list"]:
                raise ValueError(f"Селектор Периода не выбран. Пожалуйста, добавьте его на дашборд.")
        
        return self._build_final_sql(
            query_obj=query_obj,
            selector_data=selector_data,
            COLUMN_MAPPING=COLUMN_MAPPING,   
            base_facts_list=BASE_FACTS_LIST,
            ctx=ctx,
            )
    
    # проверяем, чтобы выбранные значения в селекторах не равнялись NO_SELECTOR
    def _replace_no_selector(self, selector_list): # JSON_DATASET
        """
        Replace ['No selector'] with empty list.
        
        Args:
            selector_list: List that might contain NO_SELECTOR
            
        Returns:
            Empty list if selector_list == [NO_SELECTOR], otherwise selector_list
        """
        return [] if selector_list == [NO_SELECTOR] else selector_list

    def _parse_basic_products(self, basic_products_raw: list) -> list[list[dict]]: # JSON_DATASET
        """
        Transform basic_selected_products to clean structure for CASE/WHERE generation.
        
        Input: [[{item1_dict1}, {item1_dict2}], [{item2_dict1}], ...]
        Output: [[{cleaned_dict1}, {cleaned_dict2}], [{cleaned_dict3}], ...]
        
        Each inner list represents OR conditions for one product group.
        Each dict contains only: prod_name, prod_level, prod_hier_level
        """

        if not basic_products_raw or not isinstance(basic_products_raw, list):
            return []

        # избавляемся от вложеннных списков
        if len(basic_products_raw) > 0 and isinstance(basic_products_raw[0], list):
            if len(basic_products_raw) == 1 and isinstance(basic_products_raw[0][0], list):
                basic_products_raw = basic_products_raw[0]

        cleaned_products = []

        for item in basic_products_raw:
            if isinstance(item, list):
                # создаем группу для OR или для WHEN условий
                group = []

                for prod_dict in item:
                    if isinstance(prod_dict, dict):
                        group.append({
                            PROD_NAME_COLUMN: prod_dict.get(PROD_NAME_COLUMN),
                            PROD_LEVEL_COLUMN: prod_dict.get(PROD_LEVEL_COLUMN),
                            PROD_LEVEL_NAME_COLUMN: prod_dict.get(PROD_LEVEL_NAME_COLUMN),
                            PROD_HIER_LEVEL_COLUMN: prod_dict.get(PROD_HIER_LEVEL_COLUMN),
                        })
                if group:
                    cleaned_products.append(group)

            elif isinstance(item, dict):
                # если один словарь, добавляем один раз
                cleaned_products.append({
                    PROD_NAME_COLUMN: item.get(PROD_NAME_COLUMN),
                    PROD_LEVEL_NAME_COLUMN: item.get(PROD_LEVEL_NAME_COLUMN),
                    PROD_LEVEL_COLUMN: item.get(PROD_LEVEL_COLUMN),
                    PROD_HIER_LEVEL_COLUMN: item.get(PROD_HIER_LEVEL_COLUMN)
                })

        return cleaned_products

    def _fetch_custom_products(self, ids: list[int]) -> dict[int, dict]:
        """
        По списку id достаёт кастомные продукты из PostgreSQL.
        Возвращает {id: {"name": name, "tags": [tag1, tag2, ...]}, ...}
        """
        # локальный импорт: модели ядра не должны тянуть модуль КП при старте, иначе цикл
        from superset.custom_products.services.custom_products_repository import CustomProductsRepository

        repo = CustomProductsRepository()

        result = {}
        for product in repo.get_by_ids(ids):
            static_value = product.static_value if product.static_value else {}
            tags = static_value if isinstance(static_value, list) else []
            result[product.id] = {"name": product.name, "tags": tags}
        return result

    def _get_custom_products_version(self, query_obj: QueryObjectDict) -> Optional[str]:  # JSON_DATASET
        """
        Версия кастомных продуктов запроса для включения в cache key.

        Parameters
        ----------
        query_obj : QueryObjectDict
            Словарь запроса, из которого берутся селекторы

        Returns
        -------
        Optional[str]
            Строка вида "17:2026-07-07T13:35:44|21:..." или None,
            если кастомных продуктов в запросе нет
        """
        selectors = query_obj.get("selectors", [])
        if not selectors:
            return None

        custom_product_ids = []
        for selector in selectors:
            selector_type = selector.get("type_selector")
            if selector_type == "Product":
                selected_ids = selector.get("custom_selected_products", [])
            elif selector_type == "100_Product":
                selected_ids = selector.get("custom_selected_products_100", [])
            else:
                continue

            if not selected_ids or selected_ids == [NO_SELECTOR]:
                continue

            for product_id in selected_ids:
                if product_id not in custom_product_ids:
                    custom_product_ids.append(product_id)

        if not custom_product_ids:
            return None

        # до try, чтобы ошибку импорта не проглотил warning ниже
        from superset.custom_products.services.custom_products_repository import CustomProductsRepository

        try:
            versions = CustomProductsRepository().get_versions_by_ids(custom_product_ids)
        except Exception:
            logger.warning("Failed to compute custom products version for cache key")
            return None

        if not versions:
            return None

        version_parts = []
        for product_id, updated_at in versions:
            version_parts.append(f"{product_id}:{updated_at.isoformat()}")

        return "|".join(version_parts) 

    def _parse_selectors(self, query_obj: QueryObjectDict, ctx: JsonQueryContext) -> SelectorValues: # JSON_DATASET
        """
        Returns a dict with keys:
        period_list, comparison_period_list,
        selected_markets, selected_markets_100,
        selected_products, selected_products_100,
        all_periods, all_markets, all_products,
        is_dashboard, rls_restriction
        Raises ValueError on missing selectors / RLS.
        """

        selectors = query_obj.get("selectors", [])
        rls_restriction = query_obj.get("rls_restriction", {})

        # получаем флаг группировки по периодам из query_obj
        group_by_period = query_obj.get("group_by_period", False)
        # получаем флаг использование Периода Сравнения -1
        use_comparison_period_prev = query_obj.get("use_comparison_period_prev", False)

        if not selectors:
            raise ValueError("Missing selectors in query_obj for JSON dataset")

        # временное условие, пока нет другого явного атрибута-признака, что чарт на dashboard
        if rls_restriction:
            is_dashboard = True
        else:
            is_dashboard = False

        # временный коммент, пока нет rls_restriction в query_obj в момент создания чарта
        # если чарт на dashboard, то определяем значения выбранных селекторов
        if is_dashboard:
            if not rls_restriction.get("column") or not rls_restriction.get("value"):
                raise ValueError("Missing RLS restriction in query_obj for JSON dataset")
        else:
            rls_restriction = {"column": "order_id", "value": "1"}

        all_markets = []
        selected_markets = []
        selected_markets_100 = []
        all_products = []
        selected_products = []
        selected_products_100 = []

        basic_selected_products = []
        basic_selected_products_100 = []

        custom_selected_products = []
        custom_selected_products_100 = []

        all_periods = []
        comparison_period_mode: Optional[str] = None
        period_list = []
        comparison_period_list = []
        period_selector_value: Optional[str] = None

        comparison_period_prev_list = []

        # определять значения селекторов и конвертировать их в значения из бд только при наличии чарта на дашборде
        if is_dashboard:
            datasource = self._get_datasource_for_selectors("Period")
            
            selector_filters = [{"col": rls_restriction["column"], "val": rls_restriction["value"]}]

            # загружаем таблицу периодов для селекторов периода
            period_df = datasource._fetch_from_physical_table(
                table_name=PERIOD_ORDER_TABLE_NAME,
                column_names=list(PERIOD_ORDER_SELECTOR_COLUMNS),
                filters={rls_restriction["column"]: rls_restriction["value"]},
            )
            
            for selector in selectors:
                selector_type = selector.get("type_selector")
                
                if selector_type == "Period":
                    period_selector_value = selector.get("selected_period")
                    period_list = self._process_period_selector(selector, datasource, selector_filters, period_df)
                    if period_list and period_list != [NO_SELECTOR]:
                        all_periods.extend(self._replace_no_selector(period_list))
                        
                elif selector_type == "Comparison Period":
                    selected_comparison_period = selector.get("selected_comparison_period")
                    if selected_comparison_period == COMPARISON_PERIOD_TYPES['PREVIOUS']['value']:
                        comparison_period_mode = COMPARISON_PERIOD_TYPES['PREVIOUS']['value']
                    elif selected_comparison_period == COMPARISON_PERIOD_TYPES['ANALOGOUS']['value']:
                        comparison_period_mode = COMPARISON_PERIOD_TYPES['ANALOGOUS']['value']
                    else:
                        comparison_period_mode = "custom"

                    comparison_period_list = self._process_comparison_period_selector(
                        selector, datasource, period_list, selector_filters, 
                        group_by_period, period_selector_value, period_df
                    )

                    if comparison_period_list and comparison_period_list != [NO_SELECTOR]:
                        all_periods.extend(self._replace_no_selector(comparison_period_list))

                    # Comparison Period -1
                    if use_comparison_period_prev and comparison_period_list and comparison_period_list != [NO_SELECTOR]:
                        comparison_period_prev_list = self._process_comparison_period_selector(
                            selector, datasource, comparison_period_list,
                            selector_filters, group_by_period, period_selector_value, period_df
                        )
                        # если период -1 неполный — не используем его
                        if (not comparison_period_prev_list or len(comparison_period_prev_list) < len(comparison_period_list)):
                            comparison_period_prev_list = []
                        if comparison_period_prev_list and comparison_period_prev_list != [NO_SELECTOR]:
                            all_periods.extend(self._replace_no_selector(comparison_period_prev_list))

                elif selector_type == "Market":
                    selected_markets = selector.get("selected_markets", [])
                    if selected_markets and selected_markets != [NO_SELECTOR]:
                        all_markets.extend(self._replace_no_selector(selected_markets))
                        
                elif selector_type == "100_Market":
                    selected_markets_100 = selector.get("selected_markets_100", [])
                    if selected_markets_100 and selected_markets_100 != [NO_SELECTOR]:
                        all_markets.extend(self._replace_no_selector(selected_markets_100))
                        
                elif selector_type == "Product":
                    # продукты из Продвинутого конструктора
                    selected_products = selector.get("selected_products", [])
                    # базовые продукты (из Базового)
                    basic_selected_products_raw = selector.get("basic_selected_products", [])
                    # преобразуем basic_selected_products_raw в список словарей
                    basic_selected_products = self._parse_basic_products(basic_selected_products_raw)

                    # кастомные продукты из продвинутого конструктора
                    custom_selected_product_ids = selector.get("custom_selected_products", [])

                    # временная мера, пока фронт передает оба значения селектора продуктов
                    if basic_selected_products and basic_selected_products != [NO_SELECTOR]:
                        selected_products = []
        
                    if selected_products and selected_products != [NO_SELECTOR]:
                        all_products.extend(self._replace_no_selector(flatten_and_unique(selected_products)))

                    if custom_selected_product_ids and custom_selected_product_ids != [NO_SELECTOR]:
                        # запросим доп характеристики продуктов по их присланным айди
                        custom_selected_products = self._fetch_custom_products(custom_selected_product_ids)
                        # добавляем тэги кастомных продуктов
                        # нужнос сдалать дедупликацию (мб через set?)
                        for product_data in custom_selected_products.values():
                            all_products.extend(product_data["tags"])

                elif selector_type == "100_Product":
                    selected_products_100 = selector.get("selected_products_100", [])
                    basic_selected_products_100_raw = selector.get("basic_selected_products_100", [])
                    custom_selected_product_ids_100 = selector.get("custom_selected_products_100", [])

                    # преобразуем basic_selected_products_100_raw в список словарей
                    basic_selected_products_100 = self._parse_basic_products(basic_selected_products_100_raw)
                    
                    # временная мера, пока фронт передает оба значения селектора продуктов
                    if basic_selected_products_100 and basic_selected_products_100 != [NO_SELECTOR]:
                        selected_products_100 = []
        
                    if selected_products_100 and selected_products_100 != [NO_SELECTOR]:
                        all_products.extend(self._replace_no_selector(flatten_and_unique(selected_products_100)))

                    if custom_selected_product_ids_100 and custom_selected_product_ids_100 != [NO_SELECTOR]:
                        custom_selected_products_100 = self._fetch_custom_products(custom_selected_product_ids_100)
                        for product_data in custom_selected_products_100.values():
                            all_products.extend(product_data["tags"])
        else:
            # назначаем константные значения селекторов для preview чарта
            selected_markets = CHART_PREVIEW_DATA[MARKET_COLUMN]
            selected_products = CHART_PREVIEW_DATA[PRODUCT_COLUMN]
            selected_markets_100 = CHART_PREVIEW_DATA["selected_markets_100"]
            selected_products_100 = CHART_PREVIEW_DATA["selected_products_100"]
            period_list = CHART_PREVIEW_DATA["selected_periods"]
            comparison_period_list = CHART_PREVIEW_DATA["selected_comparison_periods"]
            comparison_period_prev_list = []
            comparison_period_mode = None
            all_periods = period_list + comparison_period_list
            all_markets = selected_markets + selected_markets_100
            all_products = selected_products + selected_products_100

        # дедуплицируем тэги
        all_products = list(dict.fromkeys(all_products))

        # определяем необходимость спец символа для фактов
        # выбраны продукты через Базовый конструктор (любой из двух селекторов Product/Product100)
        basic_prod_chosen = bool(basic_selected_products or basic_selected_products_100)

        if basic_prod_chosen and ctx.estimated_candidates:
            all_basic_products = []
            all_basic_products.extend(basic_selected_products)
            all_basic_products.extend(basic_selected_products_100)

            basic_prod_chosen = self._has_multi_product_basic_definition(
                all_basic_products,
                rls_restriction["value"],
                self._get_datasource_for_selectors("Period").schema,
            )
        else:
            basic_prod_chosen = False

        # среди кастомных продуктов есть хотя бы один, состоящий из >1 продукта
        all_custom_products = []
        if isinstance(custom_selected_products, dict):
            all_custom_products.extend(custom_selected_products.values())
        if isinstance(custom_selected_products_100, dict):
            all_custom_products.extend(custom_selected_products_100.values())

        custom_prod_multi = False
        for product_data in all_custom_products:
            if len(product_data["tags"]) > 1:
                custom_prod_multi = True
                break
        is_estimated_context = basic_prod_chosen or custom_prod_multi

        return {
                "all_periods": all_periods, 
                "period_list": self._replace_no_selector(period_list), 
                "comparison_period_list": self._replace_no_selector(comparison_period_list),
                "comparison_period_prev_list": self._replace_no_selector(comparison_period_prev_list),
                "all_markets": all_markets, 
                "selected_markets": self._replace_no_selector(selected_markets), 
                "selected_markets_100": self._replace_no_selector(selected_markets_100), 
                "all_products": all_products,
                "selected_products": self._replace_no_selector(selected_products), 
                "selected_products_100": self._replace_no_selector(selected_products_100), 
                "basic_selected_products": basic_selected_products, 
                "basic_selected_products_100": basic_selected_products_100, 
                "custom_selected_products": custom_selected_products,
                "custom_selected_products_100": custom_selected_products_100,
                "is_dashboard": is_dashboard,
                "rls_restriction": rls_restriction,
                "group_by_period": group_by_period,
                "comparison_period_mode": comparison_period_mode,
                "use_comparison_period_prev": use_comparison_period_prev,
                "is_estimated_context": is_estimated_context,
                }

    def _annotate_virtual_table_period_type(
        self,
        df: pd.DataFrame,
        period_list: list[str] | None,
        comparison_period_list: list[str] | None,
    ) -> pd.DataFrame:
        """
        Attach korus-specific period type metadata to rows in virtual_table_data.

        Args:
            df: DataFrame to annotate.
            period_list: Periods selected as current periods.
            comparison_period_list: Periods selected as comparison periods.

        Returns:
            DataFrame with an extra column indicating the row's period category.
        """

        if df is None or df.empty:
            return df

        target_col = next(
            (col for col in df.columns if col.lower() == PERIOD_COLUMN_NAME.lower()),
            None,
        )
        if target_col is None:
            return df

        period_set = {value for value in (period_list or []) if value}
        comparison_set = {value for value in (comparison_period_list or []) if value}
        overlap_set = period_set & comparison_set
        comparison_only = comparison_set - overlap_set

        period_type_series = pd.Series(
            VIRTUAL_TABLE_PERIOD_TYPE_UNKNOWN, index=df.index
        )

        if comparison_only:
            period_type_series[df[target_col].isin(comparison_only)] = (
                VIRTUAL_TABLE_PERIOD_TYPE_COMPARISON
            )

        if period_set:
            period_type_series[df[target_col].isin(period_set)] = (
                VIRTUAL_TABLE_PERIOD_TYPE_CURRENT
            )

        df[VIRTUAL_TABLE_PERIOD_TYPE_COLUMN] = period_type_series

        if overlap_set:
            overlap_rows = df[df[target_col].isin(overlap_set)].copy()
            overlap_rows[VIRTUAL_TABLE_PERIOD_TYPE_COLUMN] = (
                VIRTUAL_TABLE_PERIOD_TYPE_COMPARISON
            )
            df = pd.concat([df, overlap_rows], ignore_index=True)

        return df
    
    def _extract_all_referenced_columns(self, columns: list[Column]) -> list[str]:
        """
        Extract all physical column names from both physical and adhoc columns.
        For adhoc columns, extracts column names from sqlExpression.
        """
        
        result = []
        
        for col in columns or []:
            if is_adhoc_column(col):
                sql_expr = col.get('sqlExpression', '')
                if sql_expr:
                    # извлекаем идентификаторы из sqlExpression
                    identifiers = re.findall(r'\b([a-z_][a-z0-9_]*)\b', sql_expr, re.IGNORECASE)
                    result.extend(identifiers)
            elif isinstance(col, str):
                result.append(col)
        
        return list(dict.fromkeys(result))
    
    def _build_final_sql( # JSON_DATASET
        self,
        query_obj: QueryObjectDict,
        selector_data: SelectorValues, # selector_data содержит значения выбранных селекторов
        COLUMN_MAPPING: dict, # COLUMN_MAPPING - словарь с ключами для колонок
        base_facts_list: list[str], # base_facts_list - список базовых фактов
        ctx: JsonQueryContext,
    ) -> str:
        """
        Build executable SQL for a JSON dataset chart from selector values and JSON structure.

        Inputs:
        - selector_data: parsed lists of selector values and flags
        - JSON structure: Rows, Columns, Data_viz (from self.json_structure)

        Steps:
        - Decide CROSS JOIN need via _get_cross_join_config (one row dim + both selector branches)
        - If needed → _build_cross_join_query; else → _build_single_query

        Output:
        - SQL string to be executed downstream
        """

        # возьмем данные из выбранных колонок в чарте и отфильтруем Data_viz
        query_obj_cols = self._extract_all_referenced_columns(query_obj.get("columns") or [])
        query_obj_groupby = self._extract_all_referenced_columns(query_obj.get("groupby") or [])

        query_obj_columns = query_obj_cols + query_obj_groupby
        
        data_viz = self.json_structure.get("Data_viz", [])

        data_viz_filtered = [
            col for col in data_viz 
            if col in query_obj_columns or col == COM_ID_COLUMN
        ]
        
        # парсим параметры json датасета и оборачиваем их в column для sqlalchemy операций
        rows = [*map(column, self.json_structure.get("Rows", [])), 
                column(COM_ID_COLUMN), 
                *map(column, data_viz_filtered)]
        columns_data = self.json_structure.get('Columns', []) # колонки из json_structure.get('Columns', [])
        json_row_values = self.json_structure.get("Rows") or [] #колонки из json_structure.get("Rows", [])

        # проверка на необходимость предагрегации
        pre_agg_config = self._get_pre_agg_config(selector_data, json_row_values)

        return self._build_single_query(rows, columns_data, selector_data, COLUMN_MAPPING, json_row_values, pre_agg_config, query_obj, base_facts_list, data_viz_filtered, ctx)

    def _get_pre_agg_config(self, selector_data, json_row_values) -> PreAggConfig: # JSON_DATASET
        """Determine PRE AGG configuration.

        Returns dict with keys:
        - needed: bool
        """

        basic_selected_products = selector_data.get("basic_selected_products", [])
        basic_selected_products_100 = selector_data.get("basic_selected_products_100", [])

        custom_selected_products = selector_data.get("custom_selected_products", {})
        custom_selected_products_100 = selector_data.get("custom_selected_products_100", {})

        period_list = selector_data.get("period_list", [])
        comparison_period_list = selector_data.get("comparison_period_list", [])
        # добавляем условие на флаг агрегации по периодам
        group_by_period = selector_data.get("group_by_period", False)
        
        prod_pre_agg_needed = bool(
            basic_selected_products
            or basic_selected_products_100
            or custom_selected_products
            or custom_selected_products_100
        )
        per_pre_agg_needed = group_by_period and bool(period_list or comparison_period_list)
        mkt_pre_agg_needed = False

        pre_agg_needed = prod_pre_agg_needed or per_pre_agg_needed or mkt_pre_agg_needed
        
        return PreAggConfig(
            pre_agg_needed=pre_agg_needed,
            prod_pre_agg_needed=prod_pre_agg_needed,
            per_pre_agg_needed=per_pre_agg_needed,
            mkt_pre_agg_needed=mkt_pre_agg_needed,
        )

    def _build_single_query(self, rows, columns_data, selector_data, COLUMN_MAPPING, json_row_values, pre_agg_config, query_obj, base_facts_list, data_viz_filtered, ctx: JsonQueryContext): # JSON_DATASET
        
        # получаем мету фактов для факт мэппинга и правильного Alias в CASE при построении метрик фактов
        fact_meta = self._get_facts_meta(base_facts_list)

        # 1. формируем base_req подзапрос
        # формируем base_req подзапрос для двух селекторов одного семейства в rows (per и comparison_per, prod и 100_prod, mkt и 100_mkt)
        base_req = self._build_base_req(
            rows, columns_data, base_facts_list, selector_data, pre_agg_config, fact_meta, ctx
        ).alias("base_req")

        # 2. формируем base_agg подзапрос 
        # опиционально формируем pre_agg подзапрос, который агрегирует множество значений селекторов
        # то же, что и rows, только не обернутые в column
        row_aliases = [*self.json_structure.get("Rows", []), COM_ID_COLUMN, *data_viz_filtered]

        base_agg_select_aliases = list(row_aliases)

        # формируем base_agg подзапрос для одного селектора в rows
        if pre_agg_config.pre_agg_needed:
            # создаем base_pre_agg подзапрос
            base_pre_agg = self._buld_base_pre_agg(rows, columns_data, selector_data, base_req, pre_agg_config, base_facts_list, fact_meta)

            # формируем base_agg подзапрос для одного селектора в rows
            base_agg, base_fact_columns = self._build_base_agg(
                rows, columns_data, selector_data, pre_agg_config, base_pre_agg, base_agg_select_aliases, base_facts_list, ctx
            )
        else:
            # формируем base_agg подзапрос для одного селектора в rows
            base_agg, base_fact_columns = self._build_base_agg(
                rows, columns_data, selector_data, pre_agg_config, base_req, base_agg_select_aliases, base_facts_list, ctx
            )

        # сохраняем названия колонок из columns_data и строки rows в _columns_data_names, чтобы в virtual_table были все колонки для выбранных селекторов
        rows_list = self.json_structure.get("Rows", [])
        ctx.columns_data_names = rows_list + columns_data 

        # сохраняем базовые факты для передачи фронту
        ctx.base_fact_columns = base_fact_columns

        if isinstance(base_agg, str):
            base_agg_subquery = sa.text(base_agg).subquery('base_agg')
        else:
            base_agg_subquery = base_agg.subquery('base_agg')

        # добавляем финальные формулы для фактов в select_columns
        # определяем выбранные факты в чарте
        selected_metrics = query_obj.get("metrics", [])
        selected_facts = []

        # собираем id фактов из selected_metrics
        if selected_metrics:
            for fact in selected_metrics:
                # берем ExternalCode факта из query_object
                column_name = fact.get("column", {}).get("column_name")
                if column_name:
                    selected_facts.append(column_name)
                else:
                    raise ValueError("Missing column_name in a column of a query_object in a Chart")
        
        base_columns = list(rows)

        for col in columns_data:
            base_columns.append(sa.literal_column(col))

        # перейти на базовые из справочника фактов?
        for label in base_fact_columns:
            base_columns.append(sa.literal_column(label))

        for fact in selected_facts:
            # если факт не является базовым фактом, то делаем его None
            if fact not in base_fact_columns:
                base_columns.append(sa.literal_column("CAST(NULL, 'Nullable(Float64)')").label(fact))
            else:
                base_columns.append(sa.literal_column(fact))  

        # 3. формируем и возвращаем final_agg запрос
        final_query = sa.select(*base_columns).select_from(base_agg_subquery)
        
        return str(final_query.compile(compile_kwargs={"literal_binds": True}))
    
    def _build_products_where_condition(self, product_groups: list[list[dict]]) -> sa.ClauseElement: # JSON_DATASET
        """
        Build WHERE condition for all product groups (OR between groups).

        Каждая группа — путь продукта: имена на позициях fulldesc_splitted.
        Пути с одинаковыми prod_level, prod_hier_level и позициями собираются
        в один IN по кортежу позиций, например:
            (fulldesc_splitted[1], fulldesc_splitted[3]) IN (('A', 'X'), ('A', 'Y'))
        Одна позиция — обычный IN по именам.
        """

        or_conditions = []
        # {(prod_level, prod_hier_level, indexes): [(prod_name, ...), ...]}
        grouped_paths = {}

        for product_group in product_groups:
            prod_hier_level = product_group[0].get(PROD_HIER_LEVEL_COLUMN)

            # переиспользуем разбор группы для временной таблицы базовых продуктов:
            # parts = [(index, prod_name), ...], prod_level — уровень последнего элемента группы
            row = self._basic_product_group_to_defs_row(product_group, prod_hier_level)
            if row is None:
                continue
            _, _, prod_level, parts = row

            # позиции пути и имена на них, например (1, 3) и ('25 BREWERY', 'BUHTA')
            indexes = tuple(index for index, _ in parts)
            prod_names = tuple(prod_name for _, prod_name in parts)

            # сохраняем пути продуктов одной формы: один уровень, одна иерархия, одни позиции
            key = (prod_level, prod_hier_level, indexes)
            if key not in grouped_paths:
                grouped_paths[key] = []
            grouped_paths[key].append(prod_names)

        # строим sql выражения: prod_level и prod_hier_level один раз на группу путей
        for key, paths in grouped_paths.items():
            prod_level, prod_hier_level, indexes = key

            conditions = []
            # prod_level отсекает потомков, оставляя только узлы выбранного уровня
            conditions.append(column(PROD_LEVEL_COLUMN.lower()) == prod_level)

            # фиксируем иерархию, которую выбрал пользователь
            if prod_hier_level:
                conditions.append(column(PROD_HIER_LEVEL_COLUMN.lower()) == prod_hier_level)

            conditions.append(self._build_prod_paths_in_condition(indexes, paths))

            combined = sa.and_(*conditions)

            or_conditions.append(combined.self_group()) # оборачиваем в () для OR условия

        return sa.or_(*or_conditions)

    def _build_prod_paths_in_condition(
        self,
        indexes: tuple,
        paths: list,
        path_column: str = FULLDESC_SPLITTED_COLUMN,
        temp_tables: dict | None = None,
    ) -> sa.ClauseElement: # JSON_DATASET
        """
        Build IN condition for product paths on the given path positions.

        indexes — позиции в path_column, paths — имена на этих позициях:
            indexes = (1, 3)
            paths = [('25 BREWERY', 'BUHTA'), ('25 BREWERY', 'FLOT')]

        path_column — колонка с разбитым путём продукта: fulldesc_splitted в датамарте
        или splitByString(prod_name) в product_order.
        temp_tables — куда зарегистрировать временную таблицу. По умолчанию
        self._temp_tables_info, их создаёт query(). Проверка * передаёт свой словарь
        и создаёт таблицы сама, в своём соединении.
        """
        path_columns = [literal_column(f"{path_column}[{index}]") for index in indexes]

        # одна позиция — обычный IN по именам, несколько — IN по кортежу позиций
        if len(indexes) == 1:
            column_expr = path_columns[0]
            values = [path[0] for path in paths]
        else:
            column_expr = sa.tuple_(*path_columns)
            values = paths

        # для небольших списков временная таблица не нужна
        if len(paths) <= BASIC_PROD_NAMES_INLINE_LIMIT:
            return column_expr.in_(values)

        if temp_tables is None:
            temp_tables = self._temp_tables_info

        # создаем временную таблицу с путями продуктов: одна колонка на позицию пути
        col_names = [f"p{i}" for i in range(1, len(indexes) + 1)]

        table_name = f"tmp_basic_prod_paths_{uuid.uuid4().hex[:8]}"
        temp_tables[table_name] = {
            "ddl": ", ".join(f"{name} String" for name in col_names),
            "col_names": ", ".join(col_names),
            "rows": paths,
        }

        paths_table = sa.table(table_name, *[sa.column(name) for name in col_names])

        return column_expr.in_(sa.select(*[paths_table.c[name] for name in col_names]))
    
    def _build_product_case_when(self, product_group: list[dict], prod_hier_level: int) -> tuple:
        """
        Build a single WHEN condition for CASE statement.
        Product_group represents ONE product with multiple hierarchy levels (AND conditions).
        
        Args:
            product_group: List of dicts, each containing prod_name, prod_level, prod_hier_level
            Example: [
                {"prod_name": "Beer", "prod_level": 3, "prod_hier_level": 3},
                {"prod_name": "Efes", "prod_level": 5, "prod_hier_level": 3}
            ]
        
        Returns:
            Tuple of (condition, result_value) for sa.case()
            Example: (
                and_(
                    column('fulldesc_splitted')[2] == 'Beer',
                    column('fulldesc_splitted')[4] == 'Efes',
                    column('prod_level') == 5
                ),
                literal('Beer Efes')
            )
        """
        
        conditions = []
        concat_parts = []
        final_prod_level = None

        for group_dict in product_group:
            prod_name = group_dict.get(PROD_NAME_COLUMN)
            prod_level = group_dict.get(PROD_LEVEL_COLUMN)
            prod_level_name = group_dict.get(PROD_LEVEL_NAME_COLUMN)

            if prod_name is None or prod_level is None:
                continue

            # для второй и последующих групп пропускаем элементы с prod_level == 1
            if len(product_group) > 1 and prod_level == 1:
                continue

            index = prod_level
            final_prod_level = prod_level

            # для первого и последнего уровня продукта, используем index = 1
            if prod_level == 1 or prod_level_name == "ITEM":
                index = 1
            else:
                index = index - 1

            conditions.append(
                text(f"{FULLDESC_SPLITTED_COLUMN}[{index}]") == literal(prod_name)
            )

            concat_parts.append(prod_name.strip())

        # добавляем условие для уровня продукта в конце WHEN условия
        if final_prod_level is not None:
            conditions.append(
                column(PROD_LEVEL_COLUMN.lower()) == final_prod_level
            )

        # добавляем условие для уровня иерархии продукта в конце WHEN условия
        if prod_hier_level is not None:
            conditions.append(column(PROD_HIER_LEVEL_COLUMN.lower()) == prod_hier_level)

        combined_condition = sa.and_(*conditions) if len(conditions) > 1 else conditions[0]

        if len(concat_parts) == 0:
            return None
        
        # соединяем prod_name с ' ' между ними
        concat_result_string = ' '.join(concat_parts)
        concat_result = literal(concat_result_string)

        return (combined_condition, concat_result)
    
    # преобразуем группу продуктов в строку для временной таблицы
    def _basic_product_group_to_defs_row(
        self,
        product_group: list[dict],
        prod_hier_level: int,
        label_separator: str = " ",
    ) -> tuple | None:
        """Convert one product group to a row for the bucket defs temp table."""
        parts: list[tuple] = []
        label_parts: list[str] = []
        final_prod_level: int | None = None

        for group_dict in product_group:
            prod_name = group_dict.get(PROD_NAME_COLUMN)
            prod_level = group_dict.get(PROD_LEVEL_COLUMN)
            prod_level_name = group_dict.get(PROD_LEVEL_NAME_COLUMN)

            if prod_name is None or prod_level is None:
                continue
            # для второй и последующих групп пропускаем элементы с prod_level == 1, например TOTAL BEER
            if len(product_group) > 1 and prod_level == 1:
                continue
            
            # для первого и последнего уровня продукта, используем index = 1
            # ITEM уровень является первым элементом fulldesc_splitted
            if prod_level == 1 or prod_level_name == "ITEM":
                index = 1
            else:
                index = prod_level - 1
            parts.append((int(index), str(prod_name)))
            label_parts.append(str(prod_name).strip())
            final_prod_level = int(prod_level)

        if not parts or final_prod_level is None:
            return None

        return (label_separator.join(label_parts), int(prod_hier_level), final_prod_level, parts)
    
    def _add_basic_prod_join_keys(self, defs_rows: list) -> tuple: # JSON_DATASET
        """
        Add JOIN key to rows of the basic product defs temp table.

        Ключ — имена определения на позициях, общих для всех определений уровня,
        склеенные через PROD_HIER_SEPARATOR, например:
            позиции (1, 2, 3, 4) → 'BALTIKA|-|BALTIKA|-|BALTIKA 7|-|PREMIUM'
        Последняя позиция пути одинакова у всех определений уровня,
        поэтому общих позиций всегда хотя бы одна.

        Возвращает (rows, join_indexes), где rows — строки с join_key в конце,
        join_indexes — {(prod_hier_level, prod_level): [index, ...]}.
        """

        # {(prod_hier_level, prod_level): {index, ...}} — позиции, общие для всех определений уровня
        join_indexes = {}

        for _, prod_hier_level, prod_level, parts in defs_rows:
            indexes = {index for index, _ in parts}

            key = (prod_hier_level, prod_level)
            if key not in join_indexes:
                join_indexes[key] = indexes
            else:
                join_indexes[key] = join_indexes[key] & indexes

        # позиции по возрастанию — в том же порядке ключ собирается на стороне датамарта
        for key in join_indexes:
            join_indexes[key] = sorted(join_indexes[key])

        rows = []

        for label, prod_hier_level, prod_level, parts in defs_rows:
            # имена определения на общих позициях уровня
            names_by_index = dict(parts)
            indexes = join_indexes[(prod_hier_level, prod_level)]

            join_key = PROD_HIER_SEPARATOR.join(names_by_index[index] for index in indexes)
            rows.append((label, prod_hier_level, prod_level, parts, join_key))

        return rows, join_indexes

    def _build_basic_prod_join_key_expr(self, subquery_alias: str, join_indexes: dict) -> sa.ClauseElement: # JSON_DATASET
        """
        Build JOIN key on the datamart side: names on the common positions of the row's level.

        Для каждой пары (prod_hier_level, prod_level) — своя ветка multiIf:
            multiIf(base_defs.prod_hier_level = 1 AND base_defs.prod_level = 5,
                    arrayStringConcat([base_defs.fulldesc_splitted[1], ..., base_defs.fulldesc_splitted[4]], '|-|'),
                    '')
        Веток столько, сколько уровней в выборе — размер не зависит от количества продуктов.
        """

        branches = []

        for key, indexes in join_indexes.items():
            prod_hier_level, prod_level = key

            # имена строки на общих позициях её уровня
            path_items = ", ".join(f"{subquery_alias}.fulldesc_splitted[{index}]" for index in indexes)

            branches.append(
                f"{subquery_alias}.prod_hier_level = {prod_hier_level} "
                f"AND {subquery_alias}.prod_level = {prod_level}, "
                f"arrayStringConcat([{path_items}], '{PROD_HIER_SEPARATOR}')"
            )

        # '' — для строк уровней без определений, они ни с чем не склеятся
        return literal_column(f"multiIf({', '.join(branches)}, '')")
    
    def _temp_table_value(self, value) -> str: # JSON_DATASET
        """Преобразует значение python в литерал ClickHouse для INSERT."""
        if value is None:
            return "NULL"
        if isinstance(value, (int, float)):
            return str(value)
        if isinstance(value, str):
            return "'" + value.replace("'", "''") + "'"
        if isinstance(value, (list, tuple)):
            inner = ", ".join(self._temp_table_value(x) for x in value)
            return f"[{inner}]" if isinstance(value, list) else f"({inner})"
        return "'" + str(value).replace("'", "''") + "'"

    def _create_temp_table(self, cursor, table_name: str, ddl: str, col_names: str, rows: list) -> None: # JSON_DATASET
        """
        Создаёт временную таблицу в переданном соединении и заливает данные батчами.

        TEMPORARY TABLE живёт до закрытия сессии, поэтому таблица должна создаваться
        на том же соединении, где потом выполняется запрос.
        """
        create_sql = f"CREATE TEMPORARY TABLE {table_name} ({ddl}) ENGINE = Memory"
        self.db_engine_spec.execute(cursor, create_sql)
        cursor.fetchall()

        offset = 0
        while offset < len(rows):
            chunk = rows[offset:offset + TEMP_TABLE_BATCH_SIZE]
            rows_sql = ", ".join(
                "(" + ", ".join(self._temp_table_value(cell) for cell in row) + ")"
                for row in chunk
            )
            insert_sql = f"INSERT INTO {table_name} ({col_names}) VALUES {rows_sql}"
            self.db_engine_spec.execute(cursor, insert_sql)
            cursor.fetchall()
            offset += TEMP_TABLE_BATCH_SIZE
    
    def _has_multi_product_basic_definition(
        self,
        basic_definitions: list,
        order_id: str,
        schema: str,
    ) -> bool: # JSON_DATASET
        """
        Формируем sql скрипт для проверки количества продуктов, 
        которые запрашивают выбранные характеристики базового продукта:
        - hier_level, prod_level, prod_name на выбранном уровне

        Базовый продукт определяет имя на конкретном уровне иерархии.
        Под одним именем на одном уровне может быть несколько продуктов.

        Пример sql:

            SELECT count()
            FROM schema.product_order
            WHERE order_id = 8
              AND ((splitByString('|-|', prod_name)[1] IN ('4BREWERS/VLADIMIR', '25 BREWERY/VLADIVOSTOK')
                    AND prod_level = 2 AND hier_num = 1)
                OR (splitByString('|-|', prod_name)[4] IN ('PREMIUM')
                    AND prod_level = 5 AND hier_num = 1))

        """
        start_time = time.perf_counter()
        
        condition, temp_tables = self._build_basic_definition_condition(basic_definitions)

        if condition is None:
            return False

        product_order_table = sa.table(PRODUCT_ORDER_TABLE_NAME)
        product_order_table.schema = schema

        qry = (
            sa.select(sa.func.count())
            .select_from(product_order_table)
            .where(
                sa.column("order_id") == int(order_id),
                condition,
            )
        )

        with self.database.get_sqla_engine_with_context() as engine:
            sql = str(qry.compile(
                dialect=engine.dialect,
                compile_kwargs={"literal_binds": True},
            ))
        logger.info("_has_multi_product_basic_definition: %s", sql)

        # временные таблицы session-scoped, поэтому создаём их в том же соединении,
        # в котором выполняем запрос
        conn_context = self.database.get_raw_connection(schema=schema)
        conn = conn_context.__enter__()
        cursor = conn.cursor()
        temp_tables_created = []

        try:
            for table_name, table_info in temp_tables.items():
                # TEMPORARY TABLE автоматически удаляется при закрытии сессии
                self._create_temp_table(
                    cursor,
                    table_name,
                    ddl=table_info["ddl"],
                    col_names=table_info["col_names"],
                    rows=table_info["rows"],
                )
                temp_tables_created.append(table_name)
            
            self.db_engine_spec.execute(cursor, sql)
            data = self.db_engine_spec.fetch_data(cursor)
            products_count = data[0][0] if data else 0
        finally:
            # явное удаление гарантирует очистку даже при ошибках
            for table_name in temp_tables_created:
                try:
                    self.db_engine_spec.execute(cursor, f"DROP TABLE IF EXISTS {table_name}")
                    cursor.fetchall()
                except Exception as cleanup_ex:
                    logger.warning("Cleanup of temp table %s failed: %s", table_name, cleanup_ex)

            try:
                conn_context.__exit__(None, None, None)
            except Exception:
                pass

        logger.info(
            "TIMING _has_multi_product_basic_definition: %.0f ms, definitions: %s",
            (time.perf_counter() - start_time) * 1000,
            len(basic_definitions),
        )
        
        # если продуктов больше, чем определений, то определение содержит больше одного продукта
        return products_count > len(basic_definitions)

    def _build_basic_definition_condition(self, basic_definitions: list) -> tuple: # JSON_DATASET
        """
        Build WHERE condition for all basic product definitions in product_order.

        Та же логика, что и в _build_products_where_condition: пути одной формы
        собираются в один IN по кортежу позиций, но по splitByString(prod_name)
        и hier_num вместо fulldesc_splitted и prod_hier_level.

        Возвращает (condition, temp_tables), где temp_tables —
        {имя: {"ddl", "col_names", "rows"}} для таблиц, которые надо создать
        перед выполнением запроса.
        """

        or_conditions = []
        temp_tables = {}
        # {(prod_level, prod_hier_level, indexes): [(prod_name, ...), ...]}
        grouped_paths = {}
        splitted_column = f"splitByString('{PROD_HIER_SEPARATOR}', {PROD_NAME_COLUMN.lower()})"

        for product_group in basic_definitions:
            # _parse_basic_products может вернуть одиночный словарь вместо списка
            if isinstance(product_group, dict):
                product_group = [product_group]

            prod_hier_level = product_group[0].get(PROD_HIER_LEVEL_COLUMN)

            # переиспользуем разбор группы для временной таблицы базовых продуктов:
            # parts = [(index, prod_name), ...], prod_level — уровень последнего элемента группы
            row = self._basic_product_group_to_defs_row(product_group, prod_hier_level)
            if row is None:
                continue
            _, _, prod_level, parts = row

            # позиции пути и имена на них
            indexes = tuple(index for index, _ in parts)
            prod_names = tuple(prod_name for _, prod_name in parts)

            # сохраняем пути продуктов одной формы: один уровень, одна иерархия, одни позиции
            key = (prod_level, prod_hier_level, indexes)
            if key not in grouped_paths:
                grouped_paths[key] = []
            grouped_paths[key].append(prod_names)

        # строим sql выражения: prod_level и hier_num один раз на группу путей
        for key, paths in grouped_paths.items():
            prod_level, prod_hier_level, indexes = key

            conditions = []
            # ищем узлы ровно на выбранном уровне: если под одним путём их несколько,
            # значит базовый продукт разворачивается в несколько реальных продуктов
            conditions.append(column(PROD_LEVEL_COLUMN.lower()) == prod_level)

            if prod_hier_level:
                conditions.append(column(HIER_NUM_COLUMN.lower()) == prod_hier_level)

            conditions.append(
                self._build_prod_paths_in_condition(
                    indexes,
                    paths,
                    path_column=splitted_column,
                    temp_tables=temp_tables,
                )
            )

            combined = sa.and_(*conditions)

            or_conditions.append(combined.self_group()) # оборачиваем в () для OR условия

        if not or_conditions:
            return None, {}

        return sa.or_(*or_conditions), temp_tables
    
    def _build_custom_product_branch(
        self,
        base_req,                        # базовый SELECT FROM datamart без продуктового WHERE
        where_conditions_info: list,     # список условий с тегами селекторов
        custom_products: dict,           # {id: {"name": ..., "tags": [...]}} из selector_data
        selector_type: str,              # 'Product' или 'Product100'
        subquery_alias: str,             # SQL алиас подзапроса ('base_cp' или 'base_cp100')
        skip_selector: str | None = None,     # 'Product100_basic' или 'Product_basic'
    ) -> sa.Select:
        """
        Строит ветку запроса для кастомных продуктов.
        subquery → INNER JOIN с cp_map (prd_tag, custom_product_name, custom_product_id).

        cp_map создаётся как temp table в _temp_tables_info.
        Один prd_tag может входить в несколько кастомных продуктов —
        INNER JOIN задублирует строку (намеренный независимый счёт).

        skip_selector — тег условий противоположного селектора:
            Product ветка    → 'Product100_basic'
            Product100 ветка → 'Product_basic'
        """
        # WHERE для подзапроса — все условия кроме противоположного селектора
        subquery_where = []
        for condition in where_conditions_info:
            if skip_selector is None or condition.get('selector') != skip_selector:
                subquery_where.append(condition.get('where_condition'))

        # строим rows для cp_map: [(tag, name, id), ...]
        # один tag может встречаться несколько раз — это намеренно
        cp_rows = []
        for product_id, data in custom_products.items():
            for tag in data["tags"]:
                cp_rows.append((tag, data["name"], str(product_id)))

        all_custom_tags = [] 
        for data in custom_products.values():
            all_custom_tags.extend(data["tags"])

        if all_custom_tags:
            subquery_where.append(
                self._get_in_condition_or_subquery(
                    column(PRODUCT_COLUMN), all_custom_tags, self._temp_tables_info
                )
            )

        base_req_filtered = base_req.where(and_(*subquery_where)) if subquery_where else base_req
        base_req_subquery = base_req_filtered.subquery(subquery_alias)

        # создаём temp table с маппингом prd_tag → custom_product_name
        # выполняется до основного запроса через _temp_tables_info
        cp_map_table_name = f"tmp_cp_map_{uuid.uuid4().hex[:8]}"
        self._temp_tables_info[cp_map_table_name] = {
            "ddl": "prd_tag String, custom_product_name String, custom_product_id String",
            "col_names": "prd_tag, custom_product_name, custom_product_id",
            "rows": cp_rows,
        }

        # ссылка на cp_map temp table
        cp_map = sa.table(
            cp_map_table_name,
            sa.column("prd_tag"),
            sa.column("custom_product_name"),
            sa.column("custom_product_id"),
        ).alias("cp_map")

        # INNER JOIN по prd_tag — только строки с кастомными тегами проходят
        join_condition = base_req_subquery.c[PRODUCT_COLUMN] == cp_map.c.prd_tag
        join_clause = base_req_subquery.join(cp_map, join_condition, isouter=False)

        # заменяем prod_name (prod_tags) на custom_product_id, а fulldesc на custom_product_name
        output_columns = []
        for col in base_req_subquery.c:
            col_name = (col.key or "").lower()
            if col_name == PRODUCT_COLUMN:
                output_columns.append(
                    sa.func.coalesce(
                        sa.func.nullif(cp_map.c.custom_product_id, ''), col
                    ).label(PRODUCT_COLUMN)
                )
            elif col_name == FULLDESC_COLUMN:
                output_columns.append(
                    sa.func.coalesce(
                        sa.func.nullif(cp_map.c.custom_product_name, ''), col
                    ).label(FULLDESC_COLUMN)
                )
            else:
                output_columns.append(col)

        # маркер типа селектора — используется в CASE WHEN при расчёте фактов
        output_columns.append(sa.literal_column(f"'{selector_type}'").label("selector_type"))

        return sa.select(*output_columns).select_from(join_clause)

    def _build_basic_product_branch(
        self,
        base_req,                        # базовый SELECT FROM datamart без продуктового WHERE
        where_conditions_info: list,     # список условий с тегами селекторов
        basic_prod_hier_table: str,      # имя temp table с иерархиями (из pre_agg_config)
        selector_type: str,              # 'Product' или 'Product100'
        subquery_alias: str,             # SQL алиас подзапроса ('base_defs' или 'base_defs100')
        skip_selector: str | None = None,     # 'Product100_basic' или 'Product_basic'
        hier_table_alias: str | None = None,  # SQL алиас таблицы иерархий, если None — выводится из subquery_alias
    ) -> sa.Select:
        """
        Строит ветку запроса для базовых продуктов.
        subquery → LEFT JOIN с таблицей иерархий → фильтр arrayAll.
        Возвращает Select для использования в UNION ALL или напрямую.

        skip_selector — тег условий которые нужно исключить из WHERE этой ветки:
            Product ветка    → 'Product100_basic'
            Product100 ветка → 'Product_basic'
        Если тег отсутствует в where_conditions_info — no-op, все условия включаются.
        """
        # формируем WHERE для base_req
        # убираем условия противоположного продуктового селектора
        subquery_where = []
        for condition in where_conditions_info:
            if skip_selector is None or condition.get('selector') != skip_selector:
                subquery_where.append(condition.get('where_condition'))

        # применяем WHERE к base_req — получаем отфильтрованный запрос для подзапроса
        base_req_filtered = base_req.where(and_(*subquery_where)) if subquery_where else base_req

        # оборачиваем в подзапрос — он станет основой для LEFT JOIN с таблицей иерархий
        base_req_subquery = base_req_filtered.subquery(subquery_alias)

        # ссылка на temp table с иерархиями базовых продуктов
        # колонки:
        #   label           — итоговое имя продукта
        #   prod_hier_level — уровень иерархии
        #   prod_level      — уровень продукта
        #   parts           — Array(Tuple(позиция, значение)), путь в иерархии
        #                     например: [(1, 'Total Beer'), (2, 'Beer')]
        #                     используется в arrayAll для проверки совпадения пути
        #   join_key        — имена на позициях, общих для всех определений уровня, ключ JOIN
        hier_table_alias = hier_table_alias or subquery_alias.replace("base_", "")  # base_defs → defs, base_defs100 → defs100
        prod_hier = sa.table(
            basic_prod_hier_table,
            sa.column("label"),
            sa.column("prod_hier_level"),
            sa.column("prod_level"),
            sa.column("parts"),
            sa.column("join_key"),
        ).alias(hier_table_alias)

        # позиции ключа JOIN по уровням — сохранены вместе с temp table в _apply_*
        join_indexes = self._temp_tables_info[basic_prod_hier_table].get("join_indexes")

        # LEFT JOIN base_req_subquery с таблицей иерархий по уровням продукта
        # последний элемент fulldesc_splitted — имя узла строки датамарта.
        # без этого условия каждая строка склеивается со всеми определениями своего уровня,
        # а arrayAll отбрасывает лишние пары уже после склейки
        join_condition = sa.and_(
            base_req_subquery.c.prod_hier_level == prod_hier.c.prod_hier_level,
            base_req_subquery.c.prod_level == prod_hier.c.prod_level,
            self._build_basic_prod_join_key_expr(subquery_alias, join_indexes) == prod_hier.c.join_key,
        )
        join_clause = base_req_subquery.join(prod_hier, join_condition, isouter=True)

        # фильтр: оставляем только строки где все части пути иерархии совпадают
        # label IS NOT NULL — продукт найден в таблице иерархий
        # arrayAll — каждая часть пути в fulldesc_splitted совпадает с parts
        hierarchy_filter = sa.and_(
            prod_hier.c.label.isnot(None),
            # проверяем, что строка датамарта подходит под определение: для каждой пары
            # из parts = [(4, 'SUPER PREMIUM'), (6, 'CAN (0.41L-0.6L)')] на позиции p.1
            # в fulldesc_splitted стоит имя p.2. то же самое, что условие:
            # fulldesc_splitted[4] = 'SUPER PREMIUM' AND fulldesc_splitted[6] = 'CAN (0.41L-0.6L)'
            text(
                f"arrayAll(p -> {subquery_alias}.fulldesc_splitted[p.1] = p.2, {hier_table_alias}.parts)"
            ),
        )

        # строим итоговые колонки — заменяем prod_name и fulldesc на label из таблицы иерархий
        # для остальных колонок оставляем как есть
        # COALESCE(NULLIF(label, ''), col) — берём label если не пустой, иначе оригинальное значение
        label_col = prod_hier.c.label

        output_columns = []
        for col in base_req_subquery.c:
            col_name = (col.key or "").lower()
            if col_name == PRODUCT_COLUMN:
                output_columns.append(
                    sa.func.coalesce(sa.func.nullif(label_col, ''), col).label(PRODUCT_COLUMN)
                )
            elif col_name == FULLDESC_COLUMN:
                output_columns.append(
                    sa.func.coalesce(sa.func.nullif(label_col, ''), col).label(FULLDESC_COLUMN)
                )
            else:
                output_columns.append(col)

        # добавляем маркер типа селектора — используется в CASE WHEN при расчёте фактов
        output_columns.append(sa.literal_column(f"'{selector_type}'").label("selector_type"))

        # итоговый SELECT: подзапрос с LEFT JOIN на таблицу иерархий
        return sa.select(*output_columns).select_from(join_clause).where(hierarchy_filter)

    # 1. base_req optimized
    def _build_base_req(self, rows, columns_data, base_facts_list, selector_data, pre_agg_config, fact_meta, ctx: JsonQueryContext): # JSON_DATASET
        
        # Для фактов с одинаковым source_data_column создаем алиасы с ext_code
        # Это нужно, чтобы в агрегации использовать разные имена колонок
        # Например: STORES AS STORES, STORES AS STORES_MAX
        base_fact_columns = []
        for ext_code in base_facts_list: #base_facts
            source_column = fact_meta.get(ext_code, {}).get("source_data_column", ext_code)
            # Если source_column совпадает с ext_code - используем как есть
            # Если отличается - создаем алиас: source_column AS ext_code
            if source_column == ext_code:
                base_fact_columns.append(column(source_column))
            else:
                # Создаем алиас: source_column AS ext_code
                base_fact_columns.append(column(source_column).label(ext_code))
        
        # SELECT, оборачиваем названия колонок в column для sqlalchemy операций
        select_columns = (
            rows +                              
            [column(c) for c in columns_data] +
            base_fact_columns 
        )

        # Добавляем колонки иерархии продуктов в SELECT, если нужна агрегация по продуктам
        if pre_agg_config and pre_agg_config.prod_pre_agg_needed:
            
            # проверяем, есть ли колонки с именем продукта, уровнем продукта, полным именем продукта
            required_columns = [
                PROD_NAME_COLUMN.lower(),
                PROD_LEVEL_COLUMN.lower(),
                PROD_HIER_LEVEL_COLUMN.lower(),
                FULLDESC_COLUMN.lower(),
                FULLDESC_SPLITTED_COLUMN.lower()
            ]

            existing_columns_lower = {str(col).lower() for col in select_columns}

            # Добавляем prod_name, prod_level, fulldesc, fulldesc_splitted только если их нет
            for col in required_columns:
                if col not in existing_columns_lower:
                    select_columns.append(column(col))

        # FROM для base_req
        CLICKHOUSE_DWH_DB = os.environ.get("CLICKHOUSE_DWH_DB")
        DATAMART_TABLE_NAME = os.environ.get("DATAMART_TABLE_NAME")
        table_ref = text(f"{CLICKHOUSE_DWH_DB}.{DATAMART_TABLE_NAME}")

        rls_condition = column(selector_data["rls_restriction"]["column"]) == bindparam(
            'rls_value', selector_data["rls_restriction"]["value"]
        )

        # WHERE для base_req
        # все условия WHERE для селекторов, чтобы разносить их по подзапросам
        # where_conditions_info — список условий с тегами селекторов:
        # [{'selector': 'rls', 'where_condition': ...},
        #  {'selector': 'Period', 'where_condition': ...},
        #  {'selector': 'Product_basic', 'where_condition': ...}, ...]
        # используется в кейсах ниже — каждая ветка берёт только нужные условия
        # и пропускает условия противоположной стороны по тегу selector
        where_conditions_info = []
        where_conditions_info.append({'selector': 'rls', 'where_condition': rls_condition})
        
        # where_conditions — плоский список условий для and_(*)
        # используется в кейсе 1 (обычные продукты без JOIN)
        where_conditions = [rls_condition]

        # добавляем обработку базовых продуктов при их наличии
        # selector_key параметр разделяет запросы по логике при cross join
        basic_selected_products = selector_data.get("basic_selected_products", [])
        basic_selected_products_100 = selector_data.get("basic_selected_products_100", [])

        # кастомные продукты
        custom_selected_products = selector_data.get("custom_selected_products", [])
        custom_selected_products_100 = selector_data.get("custom_selected_products_100", [])

        for selector_name, selector_value in [
                ("Period", "all_periods"),
                ("Market", "all_markets"),
                ("Product", "all_products"),
            ]:  

            # если селектор продуктов и есть базовые продукты, то пропускаем
            if selector_name == 'Product' and (
                basic_selected_products
                or basic_selected_products_100
                or custom_selected_products
                or custom_selected_products_100
            ):
                continue
            else:
                # на этом этапе нужно понимать, какое WHERE для какого селектора сфорировано
                where_conditions_info.append(self._add_filter_to_query(selector_name, selector_data[selector_value], where_conditions, COLUMN_MAPPING, self._temp_tables_info))
                    
        # если выбраны базовые продукты — подготавливаем данные для JOIN:
        # 1. создаёт temp table с иерархиями → _temp_tables_info
        # 2. добавляет WHERE условия → where_conditions_info (теги 'Product_basic' / 'Product100_basic')
        # 3. сохраняет имя temp table → pre_agg_config.basic_prod_hier_table
        # кейсы ниже используют эти данные для построения LEFT JOIN
        select_columns = self._apply_basic_product_filters(
            selector_data,
            select_columns,
            where_conditions,
            pre_agg_config,
            where_conditions_info,
            ctx
        )

        # разделяем WHERE условия на два типа:
        # обычные (IN-список) → new_where_conditions_info
        # через temp table (большой список → подзапрос) → temp_table_subqueries
        temp_table_subqueries = []

        # where_conditions_info после обработки:
        # temp table условия (is_temp_table=True) заменены на подзапросы SELECT FROM tmp_xxx
        # все условия теперь одного вида — готовы к использованию в кейсах
        new_where_conditions_info = []

        for condition in where_conditions_info:
            if condition.get('is_temp_table'):
                # добавляем условия-подзапросы в temp_table_subqueries, чтобы потом использовать их в запросе
                temp_table_subqueries.append(condition)
            else:
                # остальные условия пока не трогаем
                new_where_conditions_info.append(condition)
        
        # base_req — основа запроса: SELECT ... FROM datamart_postview
        # WHERE и JOIN добавляются ниже в зависимости от кейса
        base_req = select(select_columns).select_from(table_ref)
        
        # для больших списков значений IN-условие заменяется на подзапрос к temp table:
        # prd_tag IN (SELECT value FROM tmp_xxx)
        # это обходит ограничение max_query_size в ClickHouse
        for condition in temp_table_subqueries:
            subq_info = condition.get('where_condition', {})
            selector = condition.get('selector', '')
            
            # Создаем подзапрос SELECT value FROM temp_table
            # Используем TextAsFrom для создания подзапроса, так как таблица будет создана во время выполнения
            subquery_sql = f"SELECT {subq_info['temp_column']} FROM {subq_info['table_name']}"
            subquery = sa.select(sa.literal_column(subq_info['temp_column'])).select_from(
                TextAsFrom(text(subquery_sql), []).alias(f"temp_{subq_info['table_name']}")
            )

            condition = column(subq_info['column']).in_(subquery)
            new_where_conditions_info.append({'selector': selector, 'where_condition': condition})

        # переменные для кейсов ниже:
        # basic_prod_hier_table / basic_prod_hier_table_100 — temp tables иерархий базовых продуктов
        # selected_products / selected_products_100 — обычные теги из продвинутого конструктора
        # custom_selected_products / custom_selected_products_100 — кастомные продукты {name: [tags]}
        basic_prod_hier_table = pre_agg_config.basic_prod_hier_table
        basic_prod_hier_table_100 = pre_agg_config.basic_prod_hier_table_100
        selected_products = (selector_data or {}).get("selected_products", [])
        selected_products_100 = (selector_data or {}).get("selected_products_100", [])
        
        # формируем base_req, который потом идет в _buld_base_pre_agg для агрегации по селекторам

        # кейс 1: A — только selected_products (нет 100, базовых, кастомных)
        if (
            selected_products
            and not selected_products_100
            and not basic_prod_hier_table_100
            and not custom_selected_products
            and not custom_selected_products_100
        ):
            for condition in new_where_conditions_info:
                where_conditions.append(condition.get('where_condition'))

            if where_conditions:
                base_req = base_req.where(and_(*where_conditions))

        # кейс 2: A + A100 — оба обычных продукта (Product и Product100)
        if (
            selected_products
            and selected_products_100
            and not custom_selected_products
            and not custom_selected_products_100
        ):
            # формируем WHERE условия для обоих селекторов
            for condition in new_where_conditions_info:
                where_conditions.append(condition.get('where_condition'))

            # финальный base_req
            if where_conditions:
                base_req = base_req.where(and_(*where_conditions))

        # кейс 3: B - только базовый продукт
        if (
            basic_prod_hier_table
            and not basic_prod_hier_table_100
            and not selected_products_100
            and not custom_selected_products_100
        ):
            base_req = self._build_basic_product_branch(
                base_req, new_where_conditions_info,
                basic_prod_hier_table, 'Product', 'base_defs',
                skip_selector=None,
            )

            pre_agg_config.has_selector_type = True

        # кейс 4: B + B100 -  оба базовых продукта
        if (
            basic_prod_hier_table
            and basic_prod_hier_table_100
        ):
            product_branch = self._build_basic_product_branch(
                base_req,
                new_where_conditions_info,
                basic_prod_hier_table,
                'Product',
                'base_defs',
                skip_selector='Product100_basic',
            )

            product100_branch = self._build_basic_product_branch(
                base_req,
                new_where_conditions_info,
                basic_prod_hier_table_100,
                'Product100',
                'base_defs100',
                skip_selector='Product_basic',
            )

            pre_agg_config.has_selector_type = True

            # формируем UNION ALL запрос
            base_req = union_all(product_branch, product100_branch)

        # кейс 5: B + A100 - базовый продукт + обычный продукт100
        if (
            basic_prod_hier_table
            and selected_products_100
            and not custom_selected_products_100
        ):
            product_branch = self._build_basic_product_branch(
                base_req,
                new_where_conditions_info,
                basic_prod_hier_table,
                'Product',
                'base_defs',
                skip_selector=None,
            )

            # Продукт100 селектор на обычных тегах Продвинутого Конструктора
            subquery_where_100 = []

            for condition in new_where_conditions_info:
                if condition.get('selector') != 'Product_basic':
                    subquery_where_100.append(condition.get('where_condition'))

            # добавляем prod_tag IN (selected_products_100) — цикл это условие пропустил
            product100_filter = self._get_in_condition_or_subquery(
                column(PRODUCT_COLUMN), selected_products_100, self._temp_tables_info
            )
            if product100_filter is not None:
                subquery_where_100.append(product100_filter)

            base_req_filtered_100 = base_req.where(and_(*subquery_where_100)) if subquery_where_100 else base_req

            base_req_subquery_100 = base_req_filtered_100.subquery("base")

            output_columns_100 = []
            for col in base_req_subquery_100.c:
                output_columns_100.append(col)

            # маркер типа селектора
            output_columns_100.append(sa.literal_column("'Product100'").label("selector_type"))

            pre_agg_config.has_selector_type = True
            
            # формируем UNION ALL запрос
            base_req = union_all(
                product_branch,
                sa.select(*output_columns_100).select_from(base_req_subquery_100),
            )

        # кейс 6: A + B100 - обычный продукт + базовый продукт100
        if (
            selected_products
            and basic_prod_hier_table_100
            and not custom_selected_products
        ):
            # Продукт селектор на обычных тегах Продвинутого Конструктора
            subquery_where = []

            for condition in new_where_conditions_info:
                if condition.get('selector') != 'Product100_basic':
                    subquery_where.append(condition.get('where_condition'))

            # добавляем prod_tag IN (selected_products) — цикл это условие пропустил
            product_filter = self._get_in_condition_or_subquery(
                column(PRODUCT_COLUMN), selected_products, self._temp_tables_info
            )
            if product_filter is not None:
                subquery_where.append(product_filter)

            base_req_filtered = base_req.where(and_(*subquery_where)) if subquery_where else base_req

            base_req_subquery = base_req_filtered.subquery("base")

            output_columns = []
            for col in base_req_subquery.c:
                output_columns.append(col)

            # маркер типа селектора
            output_columns.append(sa.literal_column("'Product'").label("selector_type"))

            product100_branch = self._build_basic_product_branch(
                base_req,
                new_where_conditions_info,
                basic_prod_hier_table_100,
                'Product100',
                'base_defs100',
                skip_selector=None,
            )

            # для использования колонки selector_type в формировании CASE для расчета фактов
            pre_agg_config.has_selector_type = True

            # итоговый base_req: UNION ALL двух веток — обычный Product + базовый Product100
            base_req = union_all(
                sa.select(*output_columns).select_from(base_req_subquery),
                product100_branch,
            )

        # кейс 7: C - только кастомный Product (без Product100)
        if (
            custom_selected_products
            and not selected_products
            and not selected_products_100
            and not basic_prod_hier_table_100
            and not custom_selected_products_100
        ):
            base_req = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products, 'Product', 'base_cp',
                skip_selector=None,
            )
            pre_agg_config.has_selector_type = True

        # кейс 8: C + A100 — кастомный Product + обычный Product100
        if (
            custom_selected_products
            and selected_products_100
            and not selected_products
            and not custom_selected_products_100
        ):
            product_branch = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products, 'Product', 'base_cp',
                skip_selector=None,
            )

            # Product100 — обычные теги из Продвинутого конструктора
            subquery_where_100 = []
            for condition in new_where_conditions_info:
                if condition.get('selector') != 'Product_basic':
                    subquery_where_100.append(condition.get('where_condition'))

            # добавляем prod_tag IN (selected_products_100) — цикл это условие пропустил
            product100_filter = self._get_in_condition_or_subquery(
                column(PRODUCT_COLUMN), selected_products_100, self._temp_tables_info
            )
            if product100_filter is not None:
                subquery_where_100.append(product100_filter)

            base_req_filtered_100 = base_req.where(and_(*subquery_where_100)) if subquery_where_100 else base_req
            base_req_subquery_100 = base_req_filtered_100.subquery("base")

            output_columns_100 = []
            for col in base_req_subquery_100.c:
                output_columns_100.append(col)

            # маркер типа селектора
            output_columns_100.append(sa.literal_column("'Product100'").label("selector_type"))

            pre_agg_config.has_selector_type = True

            base_req = union_all(
                product_branch,
                sa.select(*output_columns_100).select_from(base_req_subquery_100),
            )

        # кейс 9: C + B100 — кастомный Product + базовый Product100
        if (
            custom_selected_products
            and basic_prod_hier_table_100
            and not selected_products
        ):
            product_branch = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products, 'Product', 'base_cp',
                skip_selector='Product100_basic',
            )

            product100_branch = self._build_basic_product_branch(
                base_req, new_where_conditions_info,
                basic_prod_hier_table_100, 'Product100', 'base_defs100',
                skip_selector=None,
            )

            pre_agg_config.has_selector_type = True
            base_req = union_all(product_branch, product100_branch)

        # кейс 10: C + C100 — кастомный Product + кастомный Product100
        if (
            custom_selected_products
            and custom_selected_products_100
            and not selected_products
            and not selected_products_100
        ):
            product_branch = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products, 'Product', 'base_cp',
                skip_selector=None,
            )

            product100_branch = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products_100, 'Product100', 'base_cp100',
                skip_selector=None,
            )

            pre_agg_config.has_selector_type = True
            base_req = union_all(product_branch, product100_branch)

        # кейс 11: D — обычный + кастомный Product (без Product100)
        if (
            selected_products
            and custom_selected_products
            and not selected_products_100
            and not basic_prod_hier_table_100
            and not custom_selected_products_100
        ):
            # plain ветка — обычные теги
            subquery_where = []
            for condition in new_where_conditions_info:
                if condition.get('selector') != 'Product100_basic':
                    subquery_where.append(condition.get('where_condition'))

            # добавляем prod_tag IN (selected_products) — цикл это условие пропустил
            product_filter = self._get_in_condition_or_subquery(
                column(PRODUCT_COLUMN), selected_products, self._temp_tables_info
            )
            if product_filter is not None:
                subquery_where.append(product_filter)

            base_req_filtered = base_req.where(and_(*subquery_where)) if subquery_where else base_req
            base_req_subquery = base_req_filtered.subquery("base")

            output_columns = []
            for col in base_req_subquery.c:
                output_columns.append(col)

            output_columns.append(sa.literal_column("'Product'").label("selector_type"))

            # кастомная ветка
            custom_branch = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products, 'Product', 'base_cp',
                skip_selector=None,
            )

            pre_agg_config.has_selector_type = True
            base_req = union_all(
                sa.select(*output_columns).select_from(base_req_subquery),
                custom_branch,
            )

        # кейс 12: D + A100 — (обычный + кастомный) Product + обычный Product100
        if (
            selected_products
            and custom_selected_products
            and selected_products_100
            and not custom_selected_products_100
        ):
            # plain ветка Product
            subquery_where = []
            for condition in new_where_conditions_info:
                if condition.get('selector') != 'Product100_basic':
                    subquery_where.append(condition.get('where_condition'))

            product_filter = self._get_in_condition_or_subquery(
                column(PRODUCT_COLUMN), selected_products, self._temp_tables_info
            )
            if product_filter is not None:
                subquery_where.append(product_filter)

            base_req_filtered = base_req.where(and_(*subquery_where)) if subquery_where else base_req
            base_req_subquery = base_req_filtered.subquery("base")

            output_columns = [col for col in base_req_subquery.c]
            output_columns.append(sa.literal_column("'Product'").label("selector_type"))

            # кастомная ветка Product
            custom_branch = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products, 'Product', 'base_cp',
                skip_selector=None,
            )

            # plain ветка Product100
            subquery_where_100 = []
            for condition in new_where_conditions_info:
                if condition.get('selector') != 'Product_basic':
                    subquery_where_100.append(condition.get('where_condition'))

            product100_filter = self._get_in_condition_or_subquery(
                column(PRODUCT_COLUMN), selected_products_100, self._temp_tables_info
            )
            if product100_filter is not None:
                subquery_where_100.append(product100_filter)

            base_req_filtered_100 = base_req.where(and_(*subquery_where_100)) if subquery_where_100 else base_req
            base_req_subquery_100 = base_req_filtered_100.subquery("base_100")

            output_columns_100 = [col for col in base_req_subquery_100.c]
            output_columns_100.append(sa.literal_column("'Product100'").label("selector_type"))

            pre_agg_config.has_selector_type = True
            base_req = union_all(
                sa.select(*output_columns).select_from(base_req_subquery),
                custom_branch,
                sa.select(*output_columns_100).select_from(base_req_subquery_100),
            )

        # кейс 13: D + B100 — (обычный + кастомный) Product + базовый Product100
        if (
            selected_products
            and custom_selected_products
            and basic_prod_hier_table_100
        ):
            # plain ветка Product
            subquery_where = []
            for condition in new_where_conditions_info:
                if condition.get('selector') != 'Product100_basic':
                    subquery_where.append(condition.get('where_condition'))

            product_filter = self._get_in_condition_or_subquery(
                column(PRODUCT_COLUMN), selected_products, self._temp_tables_info
            )
            if product_filter is not None:
                subquery_where.append(product_filter)

            base_req_filtered = base_req.where(and_(*subquery_where)) if subquery_where else base_req
            base_req_subquery = base_req_filtered.subquery("base")

            output_columns = [col for col in base_req_subquery.c]
            output_columns.append(sa.literal_column("'Product'").label("selector_type"))

            # кастомная ветка Product
            custom_branch = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products, 'Product', 'base_cp',
                skip_selector='Product100_basic',
            )

            # базовая ветка Product100
            product100_branch = self._build_basic_product_branch(
                base_req, new_where_conditions_info,
                basic_prod_hier_table_100, 'Product100', 'base_defs100',
                skip_selector=None,
            )

            pre_agg_config.has_selector_type = True
            base_req = union_all(
                sa.select(*output_columns).select_from(base_req_subquery),
                custom_branch,
                product100_branch,
            )

        # кейс 14: D + C100 — (обычный + кастомный) Product + кастомный Product100
        if (
            selected_products
            and custom_selected_products
            and custom_selected_products_100
            and not selected_products_100
        ):
            # plain ветка Product
            subquery_where = []
            for condition in new_where_conditions_info:
                if condition.get('selector') != 'Product100_basic':
                    subquery_where.append(condition.get('where_condition'))

            product_filter = self._get_in_condition_or_subquery(
                column(PRODUCT_COLUMN), selected_products, self._temp_tables_info
            )
            if product_filter is not None:
                subquery_where.append(product_filter)

            base_req_filtered = base_req.where(and_(*subquery_where)) if subquery_where else base_req
            base_req_subquery = base_req_filtered.subquery("base")

            output_columns = [col for col in base_req_subquery.c]
            output_columns.append(sa.literal_column("'Product'").label("selector_type"))

            # кастомная ветка Product
            custom_branch = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products, 'Product', 'base_cp',
                skip_selector=None,
            )

            # кастомная ветка Product100
            custom_branch_100 = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products_100, 'Product100', 'base_cp100',
                skip_selector=None,
            )

            pre_agg_config.has_selector_type = True
            base_req = union_all(
                sa.select(*output_columns).select_from(base_req_subquery),
                custom_branch,
                custom_branch_100,
            )

        # кейс 15: C + D100 — кастомный Product + (обычный + кастомный) Product100
        if (
            custom_selected_products
            and selected_products_100
            and custom_selected_products_100
            and not selected_products
        ):
            # кастомная ветка Product
            product_branch = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products, 'Product', 'base_cp',
                skip_selector=None,
            )

            # plain ветка Product100
            subquery_where_100 = []
            for condition in new_where_conditions_info:
                if condition.get('selector') != 'Product_basic':
                    subquery_where_100.append(condition.get('where_condition'))

            product100_filter = self._get_in_condition_or_subquery(
                column(PRODUCT_COLUMN), selected_products_100, self._temp_tables_info
            )
            if product100_filter is not None:
                subquery_where_100.append(product100_filter)

            base_req_filtered_100 = base_req.where(and_(*subquery_where_100)) if subquery_where_100 else base_req
            base_req_subquery_100 = base_req_filtered_100.subquery("base_100")

            output_columns_100 = [col for col in base_req_subquery_100.c]
            output_columns_100.append(sa.literal_column("'Product100'").label("selector_type"))

            # кастомная ветка Product100
            custom_branch_100 = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products_100, 'Product100', 'base_cp100',
                skip_selector=None,
            )

            pre_agg_config.has_selector_type = True
            base_req = union_all(
                product_branch,
                sa.select(*output_columns_100).select_from(base_req_subquery_100),
                custom_branch_100,
            )

        # кейс 16: A + C100 — обычный Product + кастомный Product100
        if (
            selected_products
            and custom_selected_products_100
            and not custom_selected_products
            and not selected_products_100
        ):
            # plain ветка Product
            subquery_where = []
            for condition in new_where_conditions_info:
                if condition.get('selector') != 'Product100_basic':
                    subquery_where.append(condition.get('where_condition'))

            product_filter = self._get_in_condition_or_subquery(
                column(PRODUCT_COLUMN), selected_products, self._temp_tables_info
            )
            if product_filter is not None:
                subquery_where.append(product_filter)

            base_req_filtered = base_req.where(and_(*subquery_where)) if subquery_where else base_req
            base_req_subquery = base_req_filtered.subquery("base")

            output_columns = [col for col in base_req_subquery.c]
            output_columns.append(sa.literal_column("'Product'").label("selector_type"))

            # кастомная ветка Product100
            custom_branch_100 = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products_100, 'Product100', 'base_cp100',
                skip_selector=None,
            )

            pre_agg_config.has_selector_type = True
            base_req = union_all(
                sa.select(*output_columns).select_from(base_req_subquery),
                custom_branch_100,
            )

        # кейс 17: B + C100 — базовый Product + кастомный Product100
        if (
            basic_prod_hier_table
            and custom_selected_products_100
            and not selected_products_100
        ):
            # базовая ветка Product
            product_branch = self._build_basic_product_branch(
                base_req, new_where_conditions_info,
                basic_prod_hier_table, 'Product', 'base_defs',
                skip_selector=None,
            )

            # кастомная ветка Product100
            custom_branch_100 = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products_100, 'Product100', 'base_cp100',
                skip_selector=None,
            )

            pre_agg_config.has_selector_type = True
            base_req = union_all(product_branch, custom_branch_100)

        # кейс 18: D + D100 — (обычный + кастомный) Product + (обычный + кастомный) Product100
        if (
            selected_products
            and custom_selected_products
            and selected_products_100
            and custom_selected_products_100
        ):
            # plain ветка Product
            subquery_where = []
            for condition in new_where_conditions_info:
                if condition.get('selector') != 'Product100_basic':
                    subquery_where.append(condition.get('where_condition'))

            product_filter = self._get_in_condition_or_subquery(
                column(PRODUCT_COLUMN), selected_products, self._temp_tables_info
            )
            if product_filter is not None:
                subquery_where.append(product_filter)

            base_req_filtered = base_req.where(and_(*subquery_where)) if subquery_where else base_req
            base_req_subquery = base_req_filtered.subquery("base")

            output_columns = [col for col in base_req_subquery.c]
            output_columns.append(sa.literal_column("'Product'").label("selector_type"))

            # кастомная ветка Product
            custom_branch = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products, 'Product', 'base_cp',
                skip_selector=None,
            )

            # plain ветка Product100
            subquery_where_100 = []
            for condition in new_where_conditions_info:
                if condition.get('selector') != 'Product_basic':
                    subquery_where_100.append(condition.get('where_condition'))

            product100_filter = self._get_in_condition_or_subquery(
                column(PRODUCT_COLUMN), selected_products_100, self._temp_tables_info
            )
            if product100_filter is not None:
                subquery_where_100.append(product100_filter)

            base_req_filtered_100 = base_req.where(and_(*subquery_where_100)) if subquery_where_100 else base_req
            base_req_subquery_100 = base_req_filtered_100.subquery("base_100")

            output_columns_100 = [col for col in base_req_subquery_100.c]
            output_columns_100.append(sa.literal_column("'Product100'").label("selector_type"))

            # кастомная ветка Product100
            custom_branch_100 = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products_100, 'Product100', 'base_cp100',
                skip_selector=None,
            )

            pre_agg_config.has_selector_type = True
            base_req = union_all(
                sa.select(*output_columns).select_from(base_req_subquery),
                custom_branch,
                sa.select(*output_columns_100).select_from(base_req_subquery_100),
                custom_branch_100,
            )

        # кейс 19: A + D100 — обычный Product + (обычный + кастомный) Product100
        if (
            selected_products
            and selected_products_100
            and custom_selected_products_100
            and not custom_selected_products
        ):
            # plain ветка Product
            subquery_where = []
            for condition in new_where_conditions_info:
                if condition.get('selector') != 'Product100_basic':
                    subquery_where.append(condition.get('where_condition'))

            product_filter = self._get_in_condition_or_subquery(
                column(PRODUCT_COLUMN), selected_products, self._temp_tables_info
            )
            if product_filter is not None:
                subquery_where.append(product_filter)

            base_req_filtered = base_req.where(and_(*subquery_where)) if subquery_where else base_req
            base_req_subquery = base_req_filtered.subquery("base")

            output_columns = [col for col in base_req_subquery.c]
            output_columns.append(sa.literal_column("'Product'").label("selector_type"))

            # plain ветка Product100
            subquery_where_100 = []
            for condition in new_where_conditions_info:
                if condition.get('selector') != 'Product_basic':
                    subquery_where_100.append(condition.get('where_condition'))

            product100_filter = self._get_in_condition_or_subquery(
                column(PRODUCT_COLUMN), selected_products_100, self._temp_tables_info
            )
            if product100_filter is not None:
                subquery_where_100.append(product100_filter)

            base_req_filtered_100 = base_req.where(and_(*subquery_where_100)) if subquery_where_100 else base_req
            base_req_subquery_100 = base_req_filtered_100.subquery("base_100")

            output_columns_100 = [col for col in base_req_subquery_100.c]
            output_columns_100.append(sa.literal_column("'Product100'").label("selector_type"))

            # кастомная ветка Product100
            custom_branch_100 = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products_100, 'Product100', 'base_cp100',
                skip_selector=None,
            )

            pre_agg_config.has_selector_type = True
            base_req = union_all(
                sa.select(*output_columns).select_from(base_req_subquery),
                sa.select(*output_columns_100).select_from(base_req_subquery_100),
                custom_branch_100,
            )

        # кейс 20: B + D100 — базовый Product + (обычный + кастомный) Product100
        if (
            basic_prod_hier_table
            and selected_products_100
            and custom_selected_products_100
        ):
            # базовая ветка Product
            product_branch = self._build_basic_product_branch(
                base_req, new_where_conditions_info,
                basic_prod_hier_table, 'Product', 'base_defs',
                skip_selector=None,
            )

            # plain ветка Product100
            subquery_where_100 = []
            for condition in new_where_conditions_info:
                if condition.get('selector') != 'Product_basic':
                    subquery_where_100.append(condition.get('where_condition'))

            product100_filter = self._get_in_condition_or_subquery(
                column(PRODUCT_COLUMN), selected_products_100, self._temp_tables_info
            )
            if product100_filter is not None:
                subquery_where_100.append(product100_filter)

            base_req_filtered_100 = base_req.where(and_(*subquery_where_100)) if subquery_where_100 else base_req
            base_req_subquery_100 = base_req_filtered_100.subquery("base_100")

            output_columns_100 = [col for col in base_req_subquery_100.c]
            output_columns_100.append(sa.literal_column("'Product100'").label("selector_type"))

            # кастомная ветка Product100
            custom_branch_100 = self._build_custom_product_branch(
                base_req, new_where_conditions_info,
                custom_selected_products_100, 'Product100', 'base_cp100',
                skip_selector='Product_basic',
            )

            pre_agg_config.has_selector_type = True
            base_req = union_all(
                product_branch,
                sa.select(*output_columns_100).select_from(base_req_subquery_100),
                custom_branch_100,
            )
        
        return base_req
    
    def _apply_basic_product_filters(
            self,
            selector_data: dict,
            select_columns: list,
            where_conditions: list,
            pre_agg_config: dict,
            where_conditions_info: list,
            ctx: JsonQueryContext
        ) -> list:
        """
        Подготавливает данные для JOIN с базовыми продуктами.

        Если выбраны базовые продукты (basic_selected_products / basic_selected_products_100):
        - создаёт temp tables с иерархиями продуктов → _temp_tables_info
        - добавляет WHERE условия → where_conditions_info
        (теги 'Product_basic' / 'Product100_basic')
        - сохраняет имена temp tables → pre_agg_config.basic_prod_hier_table

        Результат используется в кейсах _build_base_req для LEFT JOIN.
        select_columns не изменяется.
        """

        basic_selected_products = selector_data.get("basic_selected_products", [])
        basic_selected_products_100 = selector_data.get("basic_selected_products_100", [])

        if not (basic_selected_products or basic_selected_products_100):
            return select_columns

        # кейс 1: только обычные базовые продукты
        if basic_selected_products and not basic_selected_products_100:
            return self._apply_basic_products_only(
                selector_data, select_columns, where_conditions, pre_agg_config, where_conditions_info, ctx
            )
        
        # кейс 2: оба типа базовых продуктов
        if basic_selected_products and basic_selected_products_100:
            return self._apply_both_basic_products(
                selector_data, select_columns, where_conditions, pre_agg_config, where_conditions_info, ctx
            )
        
        # кейс 3: только базовые продукты 100%
        if basic_selected_products_100 and not basic_selected_products:
            return self._apply_basic_products_100_only(
                selector_data, select_columns, where_conditions, pre_agg_config, where_conditions_info, ctx
            )
        
        return select_columns

    def _compile_case_whens(self, case_whens) -> list:
        """
        Compile case whens to string.
        """
        return [
            str(when[1].compile(compile_kwargs={'literal_binds': True})).strip("'") 
            for when in case_whens
        ]
    
    def _apply_basic_products_only(
            self,
            selector_data: dict,
            select_columns: list,
            where_conditions: list,
            pre_agg_config: dict,
            where_conditions_info: list,
            ctx: JsonQueryContext
        ) -> list: 
        """
        Только базовый селектор Product (без 100).
        Создаёт temp table с иерархиями и добавляет WHERE 'Product_basic'.
        """
        # извлекаем базовые продукты из selector_data
        basic_selected_products = selector_data.get("basic_selected_products", [])

        cleaned_products = self._parse_basic_products(basic_selected_products)
        if not cleaned_products:
            return select_columns

        # добавляем в where_conditions_info условия WHERE для базовых продуктов
        where_conditions_info.append({
            'selector': 'Product_basic', 
            'where_condition': self._build_products_where_condition(cleaned_products)})
        
        defs_rows = []
        labels = []

        # формируем временную таблицу для базовых продуктов
        for group in cleaned_products:
            row = self._basic_product_group_to_defs_row(group, group[0].get(PROD_HIER_LEVEL_COLUMN))
            if row is None:
                continue
            defs_rows.append(row)
            labels.append(row[0])

        if not defs_rows:
            return select_columns

        # добавляем ключ JOIN по общим позициям уровня
        defs_rows, join_indexes = self._add_basic_prod_join_keys(defs_rows)

        # создаем временную таблицу для базовых продуктов
        table_name = f"tmp_basic_prod_defs_{uuid.uuid4().hex[:8]}"
        self._temp_tables_info[table_name] = {
            "ddl": "label String, prod_hier_level UInt16, prod_level UInt16, parts Array(Tuple(UInt16, String)), join_key String",
            "col_names": "label, prod_hier_level, prod_level, parts, join_key",
            "rows": defs_rows,
            "join_indexes": join_indexes, # позиции ключа JOIN по уровням, их читает _build_basic_product_branch
        }

        # добавляем label для базовых продуктов
        pre_agg_config.then_concat_parts_product = labels
        # имя временной таблицы для базовых продуктов
        pre_agg_config.basic_prod_hier_table = table_name

        return select_columns
    
    def _apply_both_basic_products(
            self,
            selector_data: dict,
            select_columns: list,
            where_conditions: list,
            pre_agg_config: dict,
            where_conditions_info: list,
            ctx: JsonQueryContext
        ) -> list:
        """
        Оба базовых селектора: Product и Product100.
        Создаёт две temp tables и добавляет WHERE 'Product_basic' и 'Product100_basic'.
        """
        # извлекаем только базовые продукты из selector_data
        basic_selected_products = selector_data.get("basic_selected_products", [])
        basic_selected_products_100 = selector_data.get("basic_selected_products_100", [])

        # преобразуем базовые продукты и базовые продукты 100 в список словарей
        cleaned_products = self._parse_basic_products(basic_selected_products)
        cleaned_products_100 = self._parse_basic_products(basic_selected_products_100)

        if not (cleaned_products and cleaned_products_100):
            return select_columns

        # добавляем WHERE условия для базовых продуктов при их наличии
        where_conditions_info.append({
            'selector': 'Product_basic', 
            'where_condition': self._build_products_where_condition(cleaned_products),
        })
        where_conditions_info.append({
            'selector': 'Product100_basic', 
            'where_condition': self._build_products_where_condition(cleaned_products_100),
        })
        
        # базовые продукты
        defs_rows = []
        labels = []
        for group in cleaned_products:
            row = self._basic_product_group_to_defs_row(group, group[0].get(PROD_HIER_LEVEL_COLUMN))
            if row is None:
                continue
            defs_rows.append(row)
            labels.append(row[0])
        
        if defs_rows:
            defs_rows, join_indexes = self._add_basic_prod_join_keys(defs_rows)

            table_name = f"tmp_basic_prod_defs_{uuid.uuid4().hex[:8]}"
            self._temp_tables_info[table_name] = {
                "ddl": "label String, prod_hier_level UInt16, prod_level UInt16, parts Array(Tuple(UInt16, String)), join_key String",
                "col_names": "label, prod_hier_level, prod_level, parts, join_key",
                "rows": defs_rows,
                "join_indexes": join_indexes,
            }
            # передаем в pre_agg_config
            pre_agg_config.then_concat_parts_product = labels
            pre_agg_config.basic_prod_hier_table = table_name

        # базовые продукты 100%
        defs_rows_100 = []
        labels_100 = []
        for group in cleaned_products_100:
            row = self._basic_product_group_to_defs_row(group, group[0].get(PROD_HIER_LEVEL_COLUMN))
            if row is None:
                continue
            defs_rows_100.append(row)
            labels_100.append(row[0])

        if defs_rows_100:
            defs_rows_100, join_indexes_100 = self._add_basic_prod_join_keys(defs_rows_100)

            table_name_100 = f"tmp_basic_prod_defs_100_{uuid.uuid4().hex[:8]}"
            self._temp_tables_info[table_name_100] = {
                "ddl": "label String, prod_hier_level UInt16, prod_level UInt16, parts Array(Tuple(UInt16, String)), join_key String",
                "col_names": "label, prod_hier_level, prod_level, parts, join_key",
                "rows": defs_rows_100,
                "join_indexes": join_indexes_100,
            }
            # передаем в pre_agg_config        
            pre_agg_config.then_concat_parts_product_100 = labels_100
            pre_agg_config.basic_prod_hier_table_100 = table_name_100

        return select_columns
    
    def _apply_basic_products_100_only(
            self,
            selector_data: dict,
            select_columns: list,
            where_conditions: list,
            pre_agg_config: dict,
            where_conditions_info: list,
            ctx: JsonQueryContext
        ) -> list:
        # извлекаем обычные продукты и базовые продукты 100% из selector_data
        basic_selected_products_100 = selector_data.get("basic_selected_products_100", [])

        cleaned_products_100 = self._parse_basic_products(basic_selected_products_100)
        
        if not cleaned_products_100:
            return select_columns

        # добавляем в where_conditions_info условия WHERE для базовых продуктов 100%
        where_conditions_info.append({
            'selector': 'Product100_basic', 
            'where_condition': self._build_products_where_condition(cleaned_products_100),
        })

        defs_rows = []
        labels = []

        for group in cleaned_products_100:
            row = self._basic_product_group_to_defs_row(group, group[0].get(PROD_HIER_LEVEL_COLUMN))
            if row is None:
                continue
            defs_rows.append(row)
            labels.append(row[0])

        if not defs_rows:
            return select_columns

        # добавляем ключ JOIN по общим позициям уровня
        defs_rows, join_indexes = self._add_basic_prod_join_keys(defs_rows)

        table_name = f"tmp_basic_prod_defs_100_{uuid.uuid4().hex[:8]}"
        self._temp_tables_info[table_name] = {
            "ddl": "label String, prod_hier_level UInt16, prod_level UInt16, parts Array(Tuple(UInt16, String)), join_key String",
            "col_names": "label, prod_hier_level, prod_level, parts, join_key",
            "rows": defs_rows,
            "join_indexes": join_indexes,
        }

        pre_agg_config.then_concat_parts_product_100 = labels
        pre_agg_config.basic_prod_hier_table_100 = table_name

        return select_columns
    
    # 2. агрегируем факты перед передачей в base_agg
    def _buld_base_pre_agg(self, rows, columns_data, selector_data, base_req, pre_agg_config, base_facts_list, fact_meta): # JSON_DATASET
        """
        Build base_pre_agg subquery with SUM(CASE ...) expressions per base fact.
        Aggregates data sequentially by: periods -> markets -> products
        """
        # текущий источник данных для подзапроса агрегации
        current_source = base_req

        # агрегируем по периодам
        if pre_agg_config.per_pre_agg_needed:
            current_source = self._aggregate_by_period(
                rows=rows,
                columns_data=columns_data,
                selector_data=selector_data,
                source=current_source,
                fact_aggr_methods=fact_meta,
                pre_agg_config=pre_agg_config
            )

        # # агрегируем по рынкам
        # if pre_agg_config.mkt_pre_agg_needed:
        #     aggr_mkt_subquery = self._aggregate_by_market(
        #         dimension='mkt_tag',
        #         rows=rows,
        #         columns_data=columns_data,
        #         selector_data=selector_data,
        #         source=current_source,
        #         fact_aggr_methods=fact_aggr_methods,
        #         aggr_index=1,
        #         alias='aggr_mkt',
        #         pre_agg_config=pre_agg_config
        #     )
        #     current_source = aggr_mkt_subquery

        # агрегируем по продуктам
        if pre_agg_config.prod_pre_agg_needed:
            current_source = self._aggregate_by_product(
                rows=rows,
                columns_data=columns_data,
                selector_data=selector_data,
                source=current_source,
                fact_aggr_methods=fact_meta,
                pre_agg_config=pre_agg_config
            )

        return current_source
    
    # 3. base_agg optimized
    def _build_base_agg(self, rows, columns_data, selector_data, pre_agg_config, current_source, base_agg_select_aliases, base_facts_list, ctx: JsonQueryContext):
        
        base_agg_select_columns = rows.copy() 

        # добавляем колонок из columns_data в base_agg_select_columns только для new_json датасетов
        new_json_flag = ctx.new_json_flag
        if new_json_flag and columns_data:
            for col in columns_data:
                base_agg_select_columns.append(literal_column(col))

        generated_labels = [] # для передачи базовых фактов фронту
         
        columns_data = columns_data + [str(rows[0])] # а если в rows 2 элемента? -- ошибка!

        # формируем словарь с условиями для CASE выражений для колонок из columns_data
        # Инициализируем temp_tables_info для хранения информации о временных таблицах
        when_conditions, selected_columns = self._generate_case_of_selector_conditions(
            columns_data=columns_data,
            selector_data=selector_data,
            pre_agg_config=pre_agg_config,
            temp_tables_info=self._temp_tables_info
        )

        # добавляем WHEN комбинации условий для CASE выражений в формате: SUM(CASE WHEN {base_condition} AND {period_condition}
        case_when_conditions = self._generate_case_expressions(when_conditions, selected_columns)

        # формируем отдельно для условий со значениями селекторов и краткую версию для каждого базового факта
        target_aliases_list = base_agg_select_aliases

        # если период нуждается в пре-агрегации, заменяем per_tag на per_name AS per_tag
        if pre_agg_config and pre_agg_config.per_pre_agg_needed:
            has_per_tag = any(PER_TAG_COLUMN.lower() in str(col).lower() for col in base_agg_select_columns)
            
            if has_per_tag:
                # заменяем per_tag на per_name AS per_tag
                base_agg_select_columns = [
                    column('per_name').label('per_tag')
                    if PER_TAG_COLUMN.lower() in str(col).lower()
                    else col
                    for col in base_agg_select_columns
                ]

        # если базовый продукт, то делаем замену fulldesc AS prod_name
        if pre_agg_config and pre_agg_config.prod_pre_agg_needed:
            has_prod_name = any(PROD_NAME_COLUMN.lower() in str(col).lower() for col in base_agg_select_columns)
        
            if has_prod_name:
                # заменяем prod_name на fulldesc AS prod_name
                base_agg_select_columns = [
                    column('fulldesc').label('prod_name') 
                    if PROD_NAME_COLUMN.lower() in str(col).lower() 
                    else col
                    for col in base_agg_select_columns
                ]

        # итерируемся по всем базовым фактам
        for base_fact in base_facts_list:
            # В базовом SELECT мы создали алиасы: source_column AS ext_code (если source_column != ext_code)
            # Поэтому в CASE выражениях используем ext_code (base_fact), а не source_data_column
            # Это позволяет избежать ошибки "aggregate function inside another aggregate function" в ClickHouse
            
            # итерируемся по всем условиям со значениями селекторов
            for condition_key, expression in case_when_conditions.items():

                # получаем alias для колонки из ALIAS_COLUMNS_FACTS
                alias = ALIAS_COLUMNS_FACTS.get(condition_key)

                if alias is None:
                    logger.warning(f"No alias found for condition: {condition_key}")
                    continue

                # label для колонки с обычным селектором
                label = f"{base_fact}_{alias}"
                
                # формируем колонку вместе с label для select
                # Используем base_fact (ext_code) как имя колонки из базового SELECT
                # Если source_data_column != ext_code, то в базовом SELECT был создан алиас: source_column AS ext_code
                base_agg_select_columns.append(
                    literal_column(f"{expression} THEN {base_fact} END)").label(label.upper())
                )
                # сохраняем label в список для select
                target_aliases_list.append(label.upper())

                # сохраняем label в список для передачи фронту
                generated_labels.append(label.upper())

        # копируем rows для добавления колонок из columns_data
        rows_copy = rows.copy()

        # добавляем колонок из columns_data в rows_copy только для new_json датасетов
        new_json_flag = ctx.new_json_flag
        
        if new_json_flag and columns_data:
            for col in columns_data:
                rows_copy.append(literal_column(col))
        
        query =  (
            select(*base_agg_select_columns)
            .select_from(current_source)
            .group_by(*rows_copy)
        )

        return query, generated_labels
    
    def _generate_case_of_selector_conditions(self, columns_data, #JSON_DATASET
                                selector_data=None,
                                pre_agg_config=None,
                                temp_tables_info=None):
        """
        Generate dictionary with selector column IN (selected_values) for all selectors on a dashboard.
        For large lists (> TEMP_TABLE_THRESHOLD), uses subquery SELECT from temporary table instead of direct IN.
        Example result: {'products': 'prod_tag IN ('value1', 'value2', 'value3')', 
                         'products_100': 'prod_tag IN (SELECT value FROM tmp_table)', 
                         'period': 'per_tag IN ('value1', 'value2', 'value3')', 
                         'comparison_period': 'per_tag IN ('value1', 'value2', 'value3')'}
        """
        
        # подготавливаем данные для проверки prod_tag IN для базовых продуктов
        in_basic_product_values = pre_agg_config.then_concat_parts_product
        in_basic_product_values_100 = pre_agg_config.then_concat_parts_product_100

        use_comparison_period_prev = selector_data.get("use_comparison_period_prev", False)
        group_by_period = selector_data.get("group_by_period", False)
        period_list = selector_data.get("period_list", [])
        comparison_period_list = selector_data.get("comparison_period_list", [])
        comparison_period_prev_list = selector_data.get("comparison_period_prev_list", [])

        # объединяем comparison_period и comparison_period_prev если нужно
        if use_comparison_period_prev:
            comparison_values = (
                ['comparison_period', 'comparison_period_prev'] if group_by_period
                else comparison_period_list + comparison_period_prev_list
            )
        else:
            comparison_values = (
                ['comparison_period'] if group_by_period
                else comparison_period_list
            )

        # создаем словарь, где ключ - это колонка из json_structure, а значение - это список из пар (список выбранных значений селектора, ключ селектора)
        column_mappings = {
            PRODUCT_COLUMN.lower(): [
                (in_basic_product_values if selector_data.get('basic_selected_products') else selector_data.get("selected_products"), SelectorKeys.PRODUCTS),
                (in_basic_product_values_100 if selector_data.get('basic_selected_products_100') else selector_data.get("selected_products_100"), SelectorKeys.PRODUCTS_100),
            ],
            PERIOD_COLUMN_NAME.lower(): [
                (['period'] if group_by_period else period_list, SelectorKeys.PERIOD),
                (comparison_values, SelectorKeys.COMPARISON_PERIOD),
            ],
            MARKET_COLUMN.lower(): [
                (selector_data.get("selected_markets"), SelectorKeys.MARKETS),
                (selector_data.get("selected_markets_100"), SelectorKeys.MARKETS_100),
            ],
        }

        when_conditions = {}
        selected_columns = []

        has_selector_type = pre_agg_config.has_selector_type

        # итерируемся по всем колонкам из json_structure
        for column_name, selectors_info in column_mappings.items():
            if column_name in columns_data: # что будет, если добавить сюда еще колонку из rows?
                selected_columns.append(column_name)

                # только для колонки продуктов используем selector_type
                if column_name == PRODUCT_COLUMN.lower() and has_selector_type:
                    # selector_type гарантированно присутствует в данных
                    # определяем, какие из двух веток реально присутствуют
                    has_products = (
                        selector_data.get('basic_selected_products') 
                        or selector_data.get('selected_products')
                        or selector_data.get('custom_selected_products')
                    )
                    has_products_100 = (
                        selector_data.get('basic_selected_products_100') 
                        or selector_data.get('selected_products_100')
                        or selector_data.get('custom_selected_products_100')
                    )
                    if has_products:
                        when_conditions[SelectorKeys.PRODUCTS] = "selector_type = 'Product'"
                    if has_products_100:
                        when_conditions[SelectorKeys.PRODUCTS_100] = "selector_type = 'Product100'"
                    # остальные итерации selectors_info пропускаем
                    continue

                for selector_list, selector_key in selectors_info:
                    if selector_list and selector_list != [NO_SELECTOR]: #если селектор не пустой и не равен NO_SELECTOR
                        # Для больших списков создаем временную таблицу и используем подзапрос
                        if isinstance(selector_list, list) and len(selector_list) > TEMP_TABLE_THRESHOLD:
                            table_name = f"tmp_{column_name}_{selector_key}_{uuid.uuid4().hex[:8]}"
                            temp_tables_info[table_name] = {
                                'values': list(set(v for v in selector_list if v is not None))
                            }
                            when_conditions[selector_key] = f"{column_name} IN (SELECT value FROM {table_name})"
                        else:
                            # Для маленьких списков используем прямой IN
                            when_conditions[selector_key] = f"{column_name} IN ({self._format_for_sql_in(selector_list)})"
        
        return when_conditions, selected_columns

    @staticmethod
    def _format_for_sql_in(value, temp_table_name: str = None): #JSON_DATASET
        """
        Convert list or single value to SQL IN format string with proper quotes.
        For large lists (> TEMP_TABLE_THRESHOLD), returns a subquery SELECT from temporary table.
        """
        if isinstance(value, list): #если переданное значение - список, то обернем каждое значение в кавычки
            # Use subquery for large lists if temp table is provided
            if temp_table_name and len(value) > TEMP_TABLE_THRESHOLD:
                return f"(SELECT value FROM {temp_table_name})"
            # For small lists, use direct IN clause
            quoted_values = [f"'{str(item).replace(chr(39), chr(39)+chr(39))}'" for item in value]
            return ', '.join(quoted_values) #возвращаем множество значений, через запятую
        else:
            return f"'{str(value).replace(chr(39), chr(39)+chr(39))}'" #возвращаем одно значение
    
    @staticmethod
    def _generate_case_expressions(when_conditions, selected_columns): #JSON_DATASET
        """Generate dictionary with all SUM(CASE WHEN combinations for the given conditions
           Example result: {'products': 'SUM(CASE WHEN prod_tag IN ('value1'...) AND per_tag IN ('value1'...)', -- period selector
                            'products_100': 'SUM(CASE WHEN prod_tag IN ('value1'...) AND per_tag IN ('value1'...)',} -- comparison period selector
        """

        case_when_conditions = {}

        # если выбрано одно значение в columns
        if len(selected_columns) == 1:
            if selected_columns[0] == PRODUCT_COLUMN:
                for key in [SelectorKeys.PRODUCTS, SelectorKeys.PRODUCTS_100]:
                    if key in when_conditions:
                        case_when_conditions[frozenset([key])] = f"SUM(CASE WHEN {when_conditions[key]}"
            elif selected_columns[0] == MARKET_COLUMN:
                for key in [SelectorKeys.MARKETS, SelectorKeys.MARKETS_100]:
                    if key in when_conditions:
                        case_when_conditions[frozenset([key])] = f"SUM(CASE WHEN {when_conditions[key]}"
            elif selected_columns[0] == PERIOD_COLUMN_NAME:
                for key in [SelectorKeys.PERIOD, SelectorKeys.COMPARISON_PERIOD]:
                    if key in when_conditions:
                        case_when_conditions[frozenset([key])] = f"SUM(CASE WHEN {when_conditions[key]}"
        # если выбрано 2 значения в columns
        elif len(selected_columns) == 2:
            # для продукта и рынка
            if selected_columns[0] in [PRODUCT_COLUMN, MARKET_COLUMN] and selected_columns[1] in [PRODUCT_COLUMN, MARKET_COLUMN]:
                for key in [SelectorKeys.PRODUCTS, SelectorKeys.PRODUCTS_100]:
                    if key in when_conditions:
                        for key2 in [SelectorKeys.MARKETS, SelectorKeys.MARKETS_100]:
                            if key2 in when_conditions:
                                case_when_conditions[frozenset([key, key2])] = f"SUM(CASE WHEN {when_conditions[key]} AND {when_conditions[key2]}"
            # для продукта и периода
            elif selected_columns[0] in [PRODUCT_COLUMN, PERIOD_COLUMN_NAME] and selected_columns[1] in [PRODUCT_COLUMN, PERIOD_COLUMN_NAME]:
                for key in [SelectorKeys.PRODUCTS, SelectorKeys.PRODUCTS_100]:
                    if key in when_conditions:
                        for key2 in [SelectorKeys.PERIOD, SelectorKeys.COMPARISON_PERIOD]:
                            if key2 in when_conditions:
                                case_when_conditions[frozenset([key, key2])] = f"SUM(CASE WHEN {when_conditions[key]} AND {when_conditions[key2]}"
            # для рынка и периода
            elif selected_columns[0] in [MARKET_COLUMN, PERIOD_COLUMN_NAME] and selected_columns[1] in [MARKET_COLUMN, PERIOD_COLUMN_NAME]:
                for key in [SelectorKeys.MARKETS, SelectorKeys.MARKETS_100]:
                    if key in when_conditions:
                        for key2 in [SelectorKeys.PERIOD, SelectorKeys.COMPARISON_PERIOD]:
                            if key2 in when_conditions:
                                case_when_conditions[frozenset([key, key2])] = f"SUM(CASE WHEN {when_conditions[key]} AND {when_conditions[key2]}"
        elif len(selected_columns) == 3:
            # получаем ключи для продукта, рынка и периода
            product_keys = [k for k in [SelectorKeys.PRODUCTS, SelectorKeys.PRODUCTS_100] if k in when_conditions]
            market_keys = [k for k in [SelectorKeys.MARKETS, SelectorKeys.MARKETS_100] if k in when_conditions]
            period_keys = [k for k in [SelectorKeys.PERIOD, SelectorKeys.COMPARISON_PERIOD] if k in when_conditions]

            # итерируемся по всем комбинациям ключей
            for prod_key in product_keys:
                for market_key in market_keys:
                    for period_key in period_keys:
                        combined_condition = f"SUM(CASE WHEN {when_conditions[prod_key]} AND {when_conditions[market_key]} AND {when_conditions[period_key]}"
                        case_when_conditions[frozenset([prod_key, market_key, period_key])] = combined_condition
        else:
            raise ValueError(f"В Columns в датасете должно быть 1, 2 или 3 значения, сейчас: {len(selected_columns)}")

        return case_when_conditions

    def _get_facts_meta(self, fact_codes: list[str]) -> dict[str, dict]:
        """
        Returns dict: ext_code -> {source_data_column, aggr_per, aggr_mkt, aggr_prod}
        """
        if not fact_codes:
            return {}

        stmt = select(
            BiFactList.ext_code,
            BiFactList.source_data_column,
            BiFactList.aggr_per,
            BiFactList.aggr_mkt,
            BiFactList.aggr_prod,
        ).where(
            BiFactList.fact_type == "Базовый",
            BiFactList.ext_code.in_(fact_codes),
        )

        result = {}

        for row in db.session.execute(stmt).mappings():
            ext_code = row["ext_code"]
            source = row["source_data_column"] or ext_code

            aggr_per = row["aggr_per"]
            aggr_mkt = row["aggr_mkt"]
            aggr_prod = row["aggr_prod"]

            for agg_func, name in [(aggr_per, "aggr_per"), (aggr_mkt, "aggr_mkt"), (aggr_prod, "aggr_prod")]:
                if agg_func not in VALID_AGG_FUNCTIONS:
                    raise ValueError(f"Invalid aggregation function '{agg_func}' ({name}) for fact '{ext_code}'")

            result[ext_code] = {
                "source_data_column": source,
                "aggr_per": aggr_per,
                "aggr_mkt": aggr_mkt,
                "aggr_prod": aggr_prod,
            }

        return result
    
    def _aggregate_by_period(self, rows, columns_data, selector_data, source, fact_aggr_methods, pre_agg_config=None): # JSON_DATASET
        """Simple aggregation by period dimension."""

        # создаем CASE для per_name
        case_expr = self._create_period_case(selector_data)
        
        # заменяем per_name с CASE
        rows_aggr = self._replace_column_with_case(rows, 'per_name', case_expr)
        columns_data_aggr = self._replace_column_with_case(columns_data, 'per_name', case_expr)
        
        select_columns = [text(str(r)) for r in rows_aggr] + [text(str(c)) for c in columns_data_aggr]
        
        # добавляем колонку selector_type для правильной агрегации селекторов Продукта
        if pre_agg_config.has_selector_type:
            if not any('selector_type' in str(sc).lower() for sc in select_columns):
                select_columns.append(literal_column('selector_type'))

        # расширим колонки select если обрабатываем базовые продукты
        if pre_agg_config and pre_agg_config.prod_pre_agg_needed:
            # проверяем, какие колонки есть в source и добавляем их в select_columns
            product_columns_to_carry = [
                PROD_NAME_COLUMN.lower(),
                PROD_LEVEL_COLUMN.lower(),
                FULLDESC_COLUMN.lower(),
                FULLDESC_SPLITTED_COLUMN.lower()
            ]
            
            for col_name in product_columns_to_carry:
                # добавляем колонку в select_columns только если ее нет в select_columns
                if not any(col_name in str(sc).lower() for sc in select_columns):
                    select_columns.append(literal_column(col_name))
        
        group_by_columns = [text(str(i + 1)) for i in range(len(select_columns))]
        
        # добавляем агрегированные факты
        # fact_code - это ext_code, agg_methods - это (aggr_per, aggr_mkt, aggr_prod, source_data_column)
        for fact_code, agg_methods in fact_aggr_methods.items():
            aggr_per = agg_methods["aggr_per"]
            # Используем ext_code (fact_code) как имя колонки из предыдущего подзапроса
            # Если source_data_column != ext_code, то в базовом SELECT был создан алиас: source_column AS ext_code
            # Поэтому используем ext_code, а не source_data_column
            select_columns.append(literal_column(f"{aggr_per}({fact_code})").label(fact_code))
        
        return select(*select_columns).select_from(source).group_by(*group_by_columns).alias('aggr_per')

    def _create_period_case(self, selector_data): # JSON_DATASET
        """Create CASE expression for period mapping based on selector data.
        Example result: 'CASE WHEN per_name IN ('value1'...) THEN 'period' WHEN per_name IN ('value2'...) THEN 'comparison_period' END AS per_name'"""
        period_list = selector_data.get('period_list', [])
        comparison_period_list = selector_data.get('comparison_period_list', [])
        comparison_period_prev_list = selector_data.get('comparison_period_prev_list', [])

        case_parts = []
        if period_list:
            case_parts.append(f"WHEN per_name IN ({self._format_for_sql_in(period_list)}) THEN 'period'")
        if comparison_period_list:
            case_parts.append(f"WHEN per_name IN ({self._format_for_sql_in(comparison_period_list)}) THEN 'comparison_period'")
        if comparison_period_prev_list:
            case_parts.append(f"WHEN per_name IN ({self._format_for_sql_in(comparison_period_prev_list)}) THEN 'comparison_period_prev'")

        if not case_parts:
            raise ValueError("At least one period selector must be provided")
        
        return f"CASE {' '.join(case_parts)} END AS per_name"
    
    def _aggregate_by_product(self, rows, columns_data, selector_data, source, fact_aggr_methods, pre_agg_config):
        """
        Complex aggregation by product dimension.
        Handles:
        - basic_selected_products hierarchy
        - fulldesc CASE expression
        - prod_name, prod_level, prod_hier_level columns
        """

        select_columns = list(rows)+ [column(c) for c in columns_data]

        # добавляем колонки 
        has_prod_name = any(PROD_NAME_COLUMN.lower() in str(col).lower() for col in select_columns)

        if not has_prod_name:
            select_columns.append(sa.null().label(PROD_NAME_COLUMN.lower()))

        if pre_agg_config and pre_agg_config.has_selector_type:
            select_columns.append(column('selector_type'))
        
        # преобразовываем колонки
        transformed_columns = []

        for col in select_columns:
            col_str = str(col).lower()

            col_name = col.name.lower() if hasattr(col, 'name') and col.name else col_str
            
            # заменяем prod_name на NULL
            if col_name == PROD_NAME_COLUMN.lower():
                transformed_columns.append(sa.null().label(PROD_NAME_COLUMN.lower()))
            # # заменяем prod_tag на FULLDESC
            # elif col_name == PRODUCT_COLUMN.lower():
            #     transformed_columns.append(literal_column(FULLDESC_COLUMN.lower()).label(PRODUCT_COLUMN.lower()))
            # пропускаем prod_level и fulldesc_splitted полностью
            elif col_name == PROD_LEVEL_COLUMN.lower():
                continue  # пропускаем эту колонку
            elif col_name == FULLDESC_SPLITTED_COLUMN.lower():
                continue  # пропускаем эту колонку
            elif col_name == 'selector_type':
                transformed_columns.append(col)
            else:
                # оставляем колонку как есть
                transformed_columns.append(col) #(text(str(col)))

        select_columns = transformed_columns

        group_by_columns = [text(str(i + 1)) for i in range(len(select_columns))]
        
        # добавляем агрегированные факты
        # fact_code - это ext_code, agg_methods - это (aggr_per, aggr_mkt, aggr_prod, source_data_column)
        for fact_code, agg_methods in fact_aggr_methods.items():
            aggr_prod = agg_methods["aggr_prod"]
            # Используем ext_code (fact_code) как имя колонки из предыдущего подзапроса
            # Если source_data_column != ext_code, то в базовом SELECT был создан алиас: source_column AS ext_code
            # Поэтому используем ext_code, а не source_data_column
            select_columns.append(literal_column(f"{aggr_prod}({fact_code})").label(fact_code))
        
        return select(*select_columns).select_from(source).group_by(*group_by_columns).alias('aggr_prod')

    def _build_product_condition(self, basic_products): # JSON_DATASET
        """
        Build WHERE condition for product filtering using SQLAlchemy.
        Returns SQLAlchemy expression that can be used in CASE or WHERE.
        
        Args:
            basic_products: List of product groups from basic_selected_products
            
        Returns:
            sqlalchemy.sql.elements.BooleanClauseList: OR condition of all product groups
        """
        
        if not basic_products:
            return None
        # CASE 
        # WHEN (fulldesc_splitted[2] = 'Beer' AND fulldesc_splitted[4] = 'Efes' AND prod_level = 5) THEN CONCAT('Beer', '-', 'Efes') 
        # WHEN (fulldesc_splitted[1] = prod_name_0 AND fulldesc_splitted[3] = prod_name_1 AND prod_level = 4) THEN CONCAT(prod_name_0, '-', prod_name_1) 
        # WHEN (fulldesc_splitted[2] = prod_name_0 AND fulldesc_splitted[4] = prod_name_1 AND prod_level = 3) THEN CONCAT(prod_name_0, '-', prod_name_1) 
        # END AS fulldesc,

        cleaned_products = self._parse_basic_products(basic_products)

        product_or_conditions = []

        for group_dict in cleaned_products:
            # формируем AND условия для этой группы
            conditions = []
            final_prod_level = None
            
            for prod_dict in group_dict:
                prod_name = prod_dict.get(PROD_NAME_COLUMN)
                prod_level = prod_dict.get(PROD_LEVEL_COLUMN)
                prod_level_name = prod_dict.get(PROD_LEVEL_NAME_COLUMN)
                
                if prod_name is None or prod_level is None:
                    continue

                # для второй и последующих групп пропускаем элементы с prod_level == 1
                if len(group_dict) > 1 and prod_level == 1:
                    continue
                
                index = prod_level
                final_prod_level = prod_level

                # для первого и последнего уровня продукта, используем index = 1
                if prod_level == 1 or prod_level_name == "ITEM":
                    index = 1
                else:
                    index = index - 1
                
                # добавляем условие: fulldesc_splitted[index] = 'prod_name'
                conditions.append(
                    text(f"{FULLDESC_SPLITTED_COLUMN}[{index}]") == literal(prod_name)
                )
            
            # добавляем условие для уровня продукта
            if final_prod_level is not None:
                conditions.append(
                    column('prod_level') == final_prod_level
                )
            
            # объединяем условия для этой группы с AND
            if conditions:
                group_condition = sa.and_(*conditions) if len(conditions) > 1 else conditions[0]
                product_or_conditions.append(group_condition)

        if not product_or_conditions:
            return None
        
        return sa.or_(*product_or_conditions) if len(product_or_conditions) > 1 else product_or_conditions[0]

    def _replace_column_with_case(self, columns, target_column, case_expr): # JSON_DATASET
        """
        Replace target column with CASE expression in column list.
        Returns new list without modifying original.
        Example result: [mkt_tag', 'prod_tag', 'CASE WHEN per_name IN ('value1'...) THEN 'period' WHEN per_name IN ('value2'...) THEN 'comparison_period' END AS per_name']
        """
        from sqlalchemy import text

        result = []
        for column in columns:
            if str(column) == target_column:
                result.append(case_expr)
            else:
                result.append(text(str(column)))
        return result
    
    def _get_datasource_for_selectors(self, selector: str): # JSON_DATASET and check_selectors api
        """Get and validate datasource for getting selector data"""    
        from superset.daos.datasource import DatasourceDAO

        datasource_id = get_dataset_by_name(SELECTOR_DATASOURCES.get(selector))
        if not datasource_id:
            raise ValueError(f"Missing datasource_id for {selector} selector")
        
        datasource_type = DATASOURCE_TYPE
        if not datasource_type:
            raise ValueError(f"Missing datasource_type for {selector} selector")
        
        try:
            datasource = DatasourceDAO.get_datasource(
                DatasourceType(datasource_type), datasource_id
            )
            datasource.raise_for_access()
            return datasource
        except Exception as ex:
            raise ValueError(f"Failed to get datasource for {selector}: {str(ex)}") from ex
        
    def _process_period_selector(self, selector, datasource, selector_filters, period_df=None): # JSON_DATASET
        """Process period selector based on selector type and selected period"""
        selected_period = selector.get("selected_period")
        period_selector_type = selector.get("period_selector_type")
        
        if selected_period and selected_period != NO_SELECTOR:
            if period_selector_type == 'Predefined':
                if selected_period in PERIOD_MAPPING_SELECTOR:
                    return datasource.get_periods_by_selected_value(
                        selected_period=selected_period,
                        period_column_name=PERIOD_COLUMN_NAME.upper(),
                        selector_filters=selector_filters,
                        period_df=period_df,
                    )
                # фоллбэк: значение не predefined-ключ → обрабатываем как custom-диапазон
                return datasource.get_custom_periods_by_selected_value(
                    selected_period=selected_period,
                    period_column_name=PERIOD_COLUMN_NAME.upper(),
                    selector_filters=selector_filters,
                    period_df=period_df,
                )
            elif period_selector_type == 'Custom':
                return datasource.get_custom_periods_by_selected_value(
                    selected_period=selected_period,
                    period_column_name=PERIOD_COLUMN_NAME.upper(),
                    selector_filters=selector_filters,
                    period_df=period_df,
                )
            else:
                raise ValueError(f"Unexpected period selector type: {period_selector_type}")
        return []
    
    def _process_comparison_period_selector(self, selector, datasource, period_list, selector_filters, group_by_period=False, selected_period=None, period_df=None): # JSON_DATASET
        """Process comparison period selector based on selector type and selected comparison period"""
        
        selected_comparison_period = selector.get("selected_comparison_period")
        comparison_period_selector_type = selector.get("comparison_period_selector_type")
        
        if selected_comparison_period != NO_SELECTOR:
            if comparison_period_selector_type == 'Predefined':
                if selected_comparison_period == COMPARISON_PERIOD_TYPES['ANALOGOUS']['value']:
                    return datasource.get_comparison_periods_year_analogous(
                        selected_periods=period_list,
                        period_column_name=PERIOD_COLUMN_NAME.upper(),
                        selector_filters=selector_filters,
                        period_df=period_df,
                    )
                elif selected_comparison_period == COMPARISON_PERIOD_TYPES['PREVIOUS']['value']:
                    if group_by_period and selected_period in ('YTD_month', 'YTD_week'):
                        return datasource.get_comparison_periods_year_analogous(
                            selected_periods=period_list,
                            period_column_name=PERIOD_COLUMN_NAME.upper(),
                            selector_filters=selector_filters,
                            period_df=period_df,
                        )
                    return datasource.get_comparison_periods_previous(
                        selected_periods=period_list,
                        period_column_name=PERIOD_COLUMN_NAME.upper(),
                        selector_filters=selector_filters,
                        group_by_period=group_by_period,
                        period_df=period_df,
                    )
            elif comparison_period_selector_type == 'Custom':
                return datasource.get_custom_periods_by_selected_value(
                    selected_period=selected_comparison_period,
                    period_column_name=PERIOD_COLUMN_NAME.upper(),
                    selector_filters=selector_filters,
                    period_df=period_df,
                )
            else:
                raise ValueError(f"Unexpected comparison period selector type: {comparison_period_selector_type}")
        return []
    
    def _get_in_condition_or_subquery(self, column_expr, values: list, temp_tables_info: dict = None) -> ColumnElement:
        """
        Returns IN condition or subquery for large lists.
        For lists > TEMP_TABLE_THRESHOLD, returns subquery from temp table.
        For smaller lists, returns direct IN condition.
        """
        if not values:
            return None
        
        unique_values = list(set(v for v in values if v is not None))
        if not unique_values:
            return None
        
        # Use subquery for large lists
        if len(unique_values) > TEMP_TABLE_THRESHOLD and temp_tables_info is not None:
            table_name = f"tmp_{uuid.uuid4().hex[:8]}"
            temp_tables_info[table_name] = {
                'values': unique_values
            }
            # Return subquery condition using TextAsFrom for temp table
            # Table will be created at execution time, so we use TextAsFrom to reference it
            subquery_sql = f"SELECT value FROM {table_name}"
            subquery = sa.select(sa.literal_column('value')).select_from(
                TextAsFrom(text(subquery_sql), []).alias(f"temp_{table_name}")
            )
            return column_expr.in_(subquery)
        else:
            # Use direct IN for small lists
            return column_expr.in_(unique_values)
    
    def _add_filter_to_query(self, column_name, values, where_conditions, column_mapping, temp_tables_info: dict = None): # JSON_DATASET
        """
        Add filters to a base_req query WHERE clause based on column name and values.
        For large lists (> TEMP_TABLE_THRESHOLD), uses temporary table with JOIN instead of IN clause.
        """
        if not values:
            return
        
        unique_values = list(set(v for v in values if v is not None))
        if not unique_values:
            return
        
        # Use temporary table for large lists
        use_temp_table = len(unique_values) > TEMP_TABLE_THRESHOLD
        
        if use_temp_table and temp_tables_info is not None:
            # Generate unique table name
            table_name = f"tmp_{column_name.lower()}_{uuid.uuid4().hex[:8]}"
            temp_tables_info[table_name] = {
                'values': unique_values
            }
            # # Will be joined later, just mark for creation
            # where_conditions.append({
            #     'type': 'temp_table_join',
            #     'table_name': table_name,
            #     'column': column_mapping[column_name],
            #     'temp_column': 'value'
            # })
            condition = {
                'type': 'temp_table_join',
                'table_name': table_name,
                'column': column_mapping[column_name],
                'temp_column': 'value'
            }
            return {'selector': column_name, 'where_condition': condition, 'is_temp_table': True}
        else:
            # Use direct IN clause for small lists
            # where_conditions.append(
            #     column(column_mapping[column_name]).in_(unique_values)
            # )
            condition = column(column_mapping[column_name]).in_(unique_values)
            return {'selector': column_name, 'where_condition': condition}
    
    @property
    def is_json_dataset(self) -> bool: # JSON_DATASET
        """Check if the dataset is a JSON dataset"""
        return self.sql and self.sql.strip().startswith(JSON_PREFIX)
    
    @property
    def json_structure(self) -> dict[str, Any]: # JSON_DATASET
        """Extract JSON structure from the sql field"""
        if not self.is_json_dataset:
            return None
        try:
            json_str = self.sql.strip()[len(JSON_PREFIX):].strip()
            return json.loads(json_str)
        except:
            None


sa.event.listen(SqlaTable, "before_update", SqlaTable.before_update)
sa.event.listen(SqlaTable, "after_insert", SqlaTable.after_insert)
sa.event.listen(SqlaTable, "after_delete", SqlaTable.after_delete)
sa.event.listen(SqlMetric, "after_update", SqlaTable.update_column)
sa.event.listen(TableColumn, "after_update", SqlaTable.update_column)

RLSFilterRoles = Table(
    "rls_filter_roles",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("role_id", Integer, ForeignKey("ab_role.id"), nullable=False),
    Column("rls_filter_id", Integer, ForeignKey("row_level_security_filters.id")),
)

RLSFilterTables = Table(
    "rls_filter_tables",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("table_id", Integer, ForeignKey("tables.id")),
    Column("rls_filter_id", Integer, ForeignKey("row_level_security_filters.id")),
)


class RowLevelSecurityFilter(Model, AuditMixinNullable):
    """
    Custom where clauses attached to Tables and Roles.
    """

    __tablename__ = "row_level_security_filters"
    id = Column(Integer, primary_key=True)
    name = Column(String(255), unique=True, nullable=False)
    description = Column(Text)
    filter_type = Column(
        Enum(*[filter_type.value for filter_type in utils.RowLevelSecurityFilterType])
    )
    group_key = Column(String(255), nullable=True)
    roles = relationship(
        security_manager.role_model,
        secondary=RLSFilterRoles,
        backref="row_level_security_filters",
    )
    tables = relationship(
        SqlaTable,
        overlaps="table",
        secondary=RLSFilterTables,
        backref="row_level_security_filters",
    )
    clause = Column(MediumText(), nullable=False)
