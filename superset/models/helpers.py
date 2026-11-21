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
"""a collection of model-related helper classes and functions"""
import builtins
import dataclasses
import json
import logging
import re
import uuid
from collections import defaultdict, deque
from collections.abc import Hashable
from datetime import datetime, timedelta
from json.decoder import JSONDecodeError
from typing import Any, cast, NamedTuple, Optional, TYPE_CHECKING, Union, List, \
    Generator, Dict, Set
from dateutil.relativedelta import relativedelta
import dateutil.parser
import humanize
import numpy as np
import pandas as pd
import pytz
import sqlalchemy as sa
import sqlparse
import yaml
from flask import escape, g, Markup
from flask_appbuilder import Model
from flask_appbuilder.models.decorators import renders
from flask_appbuilder.models.mixins import AuditMixin
from flask_appbuilder.security.sqla.models import User
from flask_babel import lazy_gettext as _
from jinja2.exceptions import TemplateError
from sqlalchemy import and_, Column, or_, UniqueConstraint, column, text
from sqlalchemy.exc import MultipleResultsFound
from sqlalchemy.ext.declarative import declared_attr
from sqlalchemy.orm import Mapper, validates
from sqlalchemy.sql.elements import ColumnElement, literal_column, TextClause, \
    ColumnClause
from sqlalchemy.sql.expression import Label, Select, TextAsFrom
from sqlalchemy.sql.selectable import Alias, TableClause, CTE, Select as Sel
from sqlalchemy_utils import UUIDType

from superset import app, db, is_feature_enabled, security_manager
from superset.advanced_data_type.types import AdvancedDataTypeResponse
from superset.common.db_query_status import QueryStatus
from superset.common.utils.time_range_utils import get_since_until_from_time_range
from superset.constants import (
    EMPTY_STRING,
    NULL_STRING,
    PERIOD_DEFINITIONS,
    NO_SELECTOR,
    SELECTOR_COLUMNS,
    PERIOD_MAPPING_SELECTOR,
    COMPARISON_PERIOD_DEFINITIONS_M,
    COMPARISON_PERIOD_DEFINITIONS_W,
    COMPARISON_PERIOD_TYPES,
    PERIOD_COLUMN_NAME,
    MARKET_COLUMN,
    PRODUCT_COLUMN,
    SQL_RULE_COLUMN,
    ID_COLUMN,
    TARGET_COLUMN_FOR_RULE,
    MKT_NAME_COLUMN,
    PROD_NAME_COLUMN,
    PROD_LEVEL_NAME_COLUMN,
    MKT_DISPLAY_ORDER_COLUMN,
    PROD_DISPLAY_ORDER_COLUMN,
    PROD_HIER_LEVEL_COLUMN,
    HIER_NUM_COLUMN,
    ANALOGOUS_PERIOD_MONTHS,
    ANALOGOUS_PERIOD_WEEKS,
    PER_TAG_COLUMN,
    MONTH_MAP,
    FACTS_COLUMNS_MAPPING, TARGET_DATASOURCE_COLUMNS_ADV, SELECTOR_DATASOURCES,
    TARGET_DATASOURCE_COLUMNS_BASIC,
    PRODUCT_HIERARCHIES_COLUMNS,
    PROD_LEVEL_COLUMN,
    PRODUCT_SELECTOR_COLUMNS,
    PROD_NAME_MOD,
    PROD_LEVEL_NAME_MOD, CHARS_SELECTOR_NAME, CHAR_SOFT_EMPTY,
    PRODUCT_TABLE_NAME,
    ORDER_TABLE_NAME,
    PRODUCT_COLUMNS_RAW_TO_ALIAS,
    PROD_LEVEL_RAW_COLUMN,
    PROD_ORDER_RAW_COLUMN,
    PRODUCT_HIERARCHIES_RAW_TO_ALIAS,
    PRODUCT_ORDER_SELECTOR_COLUMNS,
    PRODUCT_ORDER_HIERARCHIES_COLUMNS,
    PRODUCT_ORDER_TABLE_NAME,
    MARKET_ORDER_SELECTOR_COLUMNS,
    MARKET_ORDER_TABLE_NAME,
    PERIOD_ORDER_TABLE_NAME,
    PERIOD_ORDER_SELECTOR_COLUMNS,
    SOFT_CHARS_ORDER_TABLE,
)
from superset.korus_plugin.korus_helper import KorusHelper
from superset.utils.core import apply_max_row_limit, DatasourceType
from superset.db_engine_specs.base import TimestampExpression
from superset.errors import ErrorLevel, SupersetError, SupersetErrorType
from superset.exceptions import (
    AdvancedDataTypeResponseError,
    ColumnNotFoundException,
    QueryClauseValidationException,
    QueryObjectValidationError,
    SupersetSecurityException,
)
from superset.extensions import feature_flag_manager
from superset.jinja_context import BaseTemplateProcessor
from superset.sql_parse import (
    has_table_query,
    insert_rls_in_predicate,
    ParsedQuery,
    sanitize_clause,
)
from superset.superset_typing import (
    AdhocMetric,
    Column as ColumnTyping,
    FilterValue,
    FilterValues,
    Metric,
    OrderBy,
    QueryObjectDict,
)
from superset.utils import core as utils
from superset.utils.core import (
    GenericDataType,
    get_column_name,
    get_non_base_axis_columns,
    get_user_id,
    is_adhoc_column,
    MediumText,
    remove_duplicates,
    flatten_and_unique,
)
from superset.utils.dates import datetime_to_epoch

if TYPE_CHECKING:
    from superset.connectors.sqla.models import SqlMetric, TableColumn
    from superset.db_engine_specs import BaseEngineSpec
    from superset.models.core import Database, Engine


config = app.config
logger = logging.getLogger(__name__)

VIRTUAL_TABLE_ALIAS = "virtual_table"
SERIES_LIMIT_SUBQ_ALIAS = "series_limit"
ADVANCED_DATA_TYPES = config["ADVANCED_DATA_TYPES"]

def validate_adhoc_subquery(
    sql: str,
    database_id: int,
    default_schema: str,
) -> str:
    """
    Check if adhoc SQL contains sub-queries or nested sub-queries with table.

    If sub-queries are allowed, the adhoc SQL is modified to insert any applicable RLS
    predicates to it.

    :param sql: adhoc sql expression
    :raise SupersetSecurityException if sql contains sub-queries or
    nested sub-queries with table
    """
    statements = []
    for statement in sqlparse.parse(sql):
        if has_table_query(statement):
            if not is_feature_enabled("ALLOW_ADHOC_SUBQUERY"):
                raise SupersetSecurityException(
                    SupersetError(
                        error_type=SupersetErrorType.ADHOC_SUBQUERY_NOT_ALLOWED_ERROR,
                        message=_("Custom SQL fields cannot contain sub-queries."),
                        level=ErrorLevel.ERROR,
                    )
                )
            statement = insert_rls_in_predicate(statement, database_id, default_schema)
        statements.append(statement)

    return ";\n".join(str(statement) for statement in statements)


def json_to_dict(json_str: str) -> dict[Any, Any]:
    if json_str:
        val = re.sub(",[ \t\r\n]+}", "}", json_str)
        val = re.sub(",[ \t\r\n]+\\]", "]", val)
        return json.loads(val)

    return {}


def str_to_list(value: Any) -> List[Any]:
    """
    Simple converter for ClickHouse-style array strings
    """
    if isinstance(value, list):
        return value

    if not isinstance(value, str) or not value:
        return []

    # Handle format: "['item1', 'item2', 'item3']"
    if value.startswith('[') and value.endswith(']'):
        cleaned = value[1:-1].strip()
        if not cleaned:
            return []
        return [item.strip().strip("'\"") for item in cleaned.split(',') if item.strip()]

    return [value]


def trim_product_names(prod_names: list[str]) -> list[str]:
    """
    Optimized pure Python version.
    """
    last_ind = -1
    delimiter = "|-|"
    processed_products = {name.split(delimiter)[last_ind] for name in prod_names}

    return list(processed_products)


def convert_uuids(obj: Any) -> Any:
    """
    Convert UUID objects to str so we can use yaml.safe_dump
    """
    if isinstance(obj, uuid.UUID):
        return str(obj)

    if isinstance(obj, list):
        return [convert_uuids(el) for el in obj]

    if isinstance(obj, dict):
        return {k: convert_uuids(v) for k, v in obj.items()}

    return obj


class ImportExportMixin:
    uuid = sa.Column(
        UUIDType(binary=True), primary_key=False, unique=True, default=uuid.uuid4
    )

    export_parent: Optional[str] = None
    # The name of the attribute
    # with the SQL Alchemy back reference

    export_children: list[str] = []
    # List of (str) names of attributes
    # with the SQL Alchemy forward references

    export_fields: list[str] = []
    # The names of the attributes
    # that are available for import and export

    extra_import_fields: list[str] = []
    # Additional fields that should be imported,
    # even though they were not exported

    __mapper__: Mapper

    @classmethod
    def _unique_constraints(cls) -> list[set[str]]:
        """Get all (single column and multi column) unique constraints"""
        unique = [
            {c.name for c in u.columns}
            for u in cls.__table_args__  # type: ignore
            if isinstance(u, UniqueConstraint)
        ]
        unique.extend(
            {c.name} for c in cls.__table__.columns if c.unique  # type: ignore
        )
        return unique

    @classmethod
    def parent_foreign_key_mappings(cls) -> dict[str, str]:
        """Get a mapping of foreign name to the local name of foreign keys"""
        parent_rel = cls.__mapper__.relationships.get(cls.export_parent)
        if parent_rel:
            return {l.name: r.name for (l, r) in parent_rel.local_remote_pairs}
        return {}

    @classmethod
    def export_schema(
        cls, recursive: bool = True, include_parent_ref: bool = False
    ) -> dict[str, Any]:
        """Export schema as a dictionary"""
        parent_excludes = set()
        if not include_parent_ref:
            parent_ref = cls.__mapper__.relationships.get(cls.export_parent)
            if parent_ref:
                parent_excludes = {column.name for column in parent_ref.local_columns}

        def formatter(column: sa.Column) -> str:
            return (
                f"{str(column.type)} Default ({column.default.arg})"
                if column.default
                else str(column.type)
            )

        schema: dict[str, Any] = {
            column.name: formatter(column)
            for column in cls.__table__.columns  # type: ignore
            if (column.name in cls.export_fields and column.name not in parent_excludes)
        }
        if recursive:
            for column in cls.export_children:
                child_class = cls.__mapper__.relationships[column].argument.class_
                schema[column] = [
                    child_class.export_schema(
                        recursive=recursive, include_parent_ref=include_parent_ref
                    )
                ]
        return schema

    @classmethod
    def import_from_dict(
        # pylint: disable=too-many-arguments,too-many-branches,too-many-locals
        cls,
        dict_rep: dict[Any, Any],
        parent: Optional[Any] = None,
        recursive: bool = True,
        sync: Optional[list[str]] = None,
        allow_reparenting: bool = False,
    ) -> Any:
        """Import obj from a dictionary"""
        if sync is None:
            sync = []
        parent_refs = cls.parent_foreign_key_mappings()
        export_fields = (
            set(cls.export_fields)
            | set(cls.extra_import_fields)
            | set(parent_refs.keys())
            | {"uuid"}
        )
        new_children = {c: dict_rep[c] for c in cls.export_children if c in dict_rep}
        unique_constraints = cls._unique_constraints()

        filters = []  # Using these filters to check if obj already exists

        # Remove fields that should not get imported
        for k in list(dict_rep):
            if k not in export_fields and k not in parent_refs:
                del dict_rep[k]

        if not parent:
            if cls.export_parent:
                for prnt in parent_refs.keys():
                    if prnt not in dict_rep:
                        raise RuntimeError(f"{cls.__name__}: Missing field {prnt}")
        else:
            # Set foreign keys to parent obj
            for k, v in parent_refs.items():
                dict_rep[k] = getattr(parent, v)

        if not allow_reparenting:
            # Add filter for parent obj
            filters.extend(
                [getattr(cls, k) == dict_rep.get(k) for k in parent_refs.keys()]
            )

        # Add filter for unique constraints
        ucs = [
            and_(
                *[
                    getattr(cls, k) == dict_rep.get(k)
                    for k in cs
                    if dict_rep.get(k) is not None
                ]
            )
            for cs in unique_constraints
        ]
        filters.append(or_(*ucs))

        # Check if object already exists in DB, break if more than one is found
        try:
            obj_query = db.session.query(cls).filter(and_(*filters))
            obj = obj_query.one_or_none()
        except MultipleResultsFound as ex:
            logger.error(
                "Error importing %s \n %s \n %s",
                cls.__name__,
                str(obj_query),
                yaml.safe_dump(dict_rep),
                exc_info=True,
            )
            raise ex

        if not obj:
            is_new_obj = True
            # Create new DB object
            obj = cls(**dict_rep)
            logger.info("Importing new %s %s", obj.__tablename__, str(obj))
            if cls.export_parent and parent:
                setattr(obj, cls.export_parent, parent)
            db.session.add(obj)
        else:
            is_new_obj = False
            logger.info("Updating %s %s", obj.__tablename__, str(obj))
            # Update columns
            for k, v in dict_rep.items():
                setattr(obj, k, v)

        # Recursively create children
        if recursive:
            for child in cls.export_children:
                argument = cls.__mapper__.relationships[child].argument
                child_class = (
                    argument.class_ if hasattr(argument, "class_") else argument
                )
                added = []
                for c_obj in new_children.get(child, []):
                    added.append(
                        child_class.import_from_dict(
                            dict_rep=c_obj, parent=obj, sync=sync
                        )
                    )
                # If children should get synced, delete the ones that did not
                # get updated.
                if child in sync and not is_new_obj:
                    back_refs = child_class.parent_foreign_key_mappings()
                    delete_filters = [
                        getattr(child_class, k) == getattr(obj, back_refs.get(k))
                        for k in back_refs.keys()
                    ]
                    to_delete = set(
                        db.session.query(child_class).filter(and_(*delete_filters))
                    ).difference(set(added))
                    for o in to_delete:
                        logger.info("Deleting %s %s", child, str(obj))
                        db.session.delete(o)

        return obj

    def export_to_dict(
        self,
        recursive: bool = True,
        include_parent_ref: bool = False,
        include_defaults: bool = False,
        export_uuids: bool = False,
    ) -> dict[Any, Any]:
        """Export obj to dictionary"""
        export_fields = set(self.export_fields)
        if export_uuids:
            export_fields.add("uuid")
            if "id" in export_fields:
                export_fields.remove("id")

        cls = self.__class__
        parent_excludes = set()
        if recursive and not include_parent_ref:
            parent_ref = cls.__mapper__.relationships.get(cls.export_parent)
            if parent_ref:
                parent_excludes = {c.name for c in parent_ref.local_columns}
        dict_rep = {
            c.name: getattr(self, c.name)
            for c in cls.__table__.columns  # type: ignore
            if (
                c.name in export_fields
                and c.name not in parent_excludes
                and (
                    include_defaults
                    or (
                        getattr(self, c.name) is not None
                        and (not c.default or getattr(self, c.name) != c.default.arg)
                    )
                )
            )
        }

        # sort according to export_fields using DSU (decorate, sort, undecorate)
        order = {field: i for i, field in enumerate(self.export_fields)}
        decorated_keys = [(order.get(k, len(order)), k) for k in dict_rep]
        decorated_keys.sort()
        dict_rep = {k: dict_rep[k] for _, k in decorated_keys}

        if recursive:
            for cld in self.export_children:
                # sorting to make lists of children stable
                dict_rep[cld] = sorted(
                    [
                        child.export_to_dict(
                            recursive=recursive,
                            include_parent_ref=include_parent_ref,
                            include_defaults=include_defaults,
                        )
                        for child in getattr(self, cld)
                    ],
                    key=lambda k: sorted(str(k.items())),
                )

        return convert_uuids(dict_rep)

    def override(self, obj: Any) -> None:
        """Overrides the plain fields of the dashboard."""
        for field in obj.__class__.export_fields:
            setattr(self, field, getattr(obj, field))

    def copy(self) -> Any:
        """Creates a copy of the dashboard without relationships."""
        new_obj = self.__class__()
        new_obj.override(self)
        return new_obj

    def alter_params(self, **kwargs: Any) -> None:
        params = self.params_dict
        params.update(kwargs)
        self.params = json.dumps(params)

    def remove_params(self, param_to_remove: str) -> None:
        params = self.params_dict
        params.pop(param_to_remove, None)
        self.params = json.dumps(params)

    def reset_ownership(self) -> None:
        """object will belong to the user the current user"""
        # make sure the object doesn't have relations to a user
        # it will be filled by appbuilder on save
        self.created_by = None
        self.changed_by = None
        # flask global context might not exist (in cli or tests for example)
        self.owners = []
        if g and hasattr(g, "user"):
            self.owners = [g.user]

    @property
    def params_dict(self) -> dict[Any, Any]:
        return json_to_dict(self.params)

    @property
    def template_params_dict(self) -> dict[Any, Any]:
        return json_to_dict(self.template_params)  # type: ignore


def _user(user: User) -> str:
    if not user:
        return ""
    return escape(user)


class AuditMixinNullable(AuditMixin):
    """Altering the AuditMixin to use nullable fields

    Allows creating objects programmatically outside of CRUD
    """

    created_on = sa.Column(sa.DateTime, default=datetime.now, nullable=True)
    changed_on = sa.Column(
        sa.DateTime, default=datetime.now, onupdate=datetime.now, nullable=True
    )

    @declared_attr
    def created_by_fk(self) -> sa.Column:  # pylint: disable=arguments-renamed
        return sa.Column(
            sa.Integer,
            sa.ForeignKey("ab_user.id"),
            default=get_user_id,
            nullable=True,
        )

    @declared_attr
    def changed_by_fk(self) -> sa.Column:  # pylint: disable=arguments-renamed
        return sa.Column(
            sa.Integer,
            sa.ForeignKey("ab_user.id"),
            default=get_user_id,
            onupdate=get_user_id,
            nullable=True,
        )

    @property
    def created_by_name(self) -> str:
        if self.created_by:
            return escape(f"{self.created_by}")
        return ""

    @property
    def changed_by_name(self) -> str:
        if self.changed_by:
            return escape(f"{self.changed_by}")
        return ""

    @renders("created_by")
    def creator(self) -> Union[Markup, str]:
        return _user(self.created_by)

    @property
    def changed_by_(self) -> Union[Markup, str]:
        return _user(self.changed_by)

    @renders("changed_on")
    def changed_on_(self) -> Markup:
        return Markup(f'<span class="no-wrap">{self.changed_on}</span>')

    @renders("changed_on")
    def changed_on_delta_humanized(self) -> str:
        return self.changed_on_humanized

    @renders("changed_on")
    def changed_on_dttm(self) -> float:
        return datetime_to_epoch(self.changed_on)

    @renders("created_on")
    def created_on_delta_humanized(self) -> str:
        return self.created_on_humanized

    @renders("changed_on")
    def changed_on_utc(self) -> str:
        # Convert naive datetime to UTC
        return self.changed_on.astimezone(pytz.utc).strftime("%Y-%m-%dT%H:%M:%S.%f%z")

    @property
    def changed_on_humanized(self) -> str:
        return humanize.naturaltime(datetime.now() - self.changed_on)

    @property
    def created_on_humanized(self) -> str:
        return humanize.naturaltime(datetime.now() - self.created_on)

    @renders("changed_on")
    def modified(self) -> Markup:
        return Markup(f'<span class="no-wrap">{self.changed_on_humanized}</span>')


class QueryResult:  # pylint: disable=too-few-public-methods
    """Object returned by the query interface"""

    def __init__(  # pylint: disable=too-many-arguments
        self,
        df: pd.DataFrame,
        query: str,
        duration: timedelta,
        applied_template_filters: Optional[list[str]] = None,
        applied_filter_columns: Optional[list[ColumnTyping]] = None,
        rejected_filter_columns: Optional[list[ColumnTyping]] = None,
        status: str = QueryStatus.SUCCESS,
        error_message: Optional[str] = None,
        errors: Optional[list[dict[str, Any]]] = None,
        from_dttm: Optional[datetime] = None,
        to_dttm: Optional[datetime] = None,
    ) -> None:
        self.df = df
        self.query = query
        self.duration = duration
        self.applied_template_filters = applied_template_filters or []
        self.applied_filter_columns = applied_filter_columns or []
        self.rejected_filter_columns = rejected_filter_columns or []
        self.status = status
        self.error_message = error_message
        self.errors = errors or []
        self.from_dttm = from_dttm
        self.to_dttm = to_dttm
        self.sql_rowcount = len(self.df.index) if not self.df.empty else 0


class ExtraJSONMixin:
    """Mixin to add an `extra` column (JSON) and utility methods"""

    extra_json = sa.Column(MediumText(), default="{}")

    @property
    def extra(self) -> dict[str, Any]:
        try:
            return json.loads(self.extra_json or "{}") or {}
        except (TypeError, JSONDecodeError) as exc:
            logger.error(
                "Unable to load an extra json: %r. Leaving empty.", exc, exc_info=True
            )
            return {}

    @extra.setter
    def extra(self, extras: dict[str, Any]) -> None:
        self.extra_json = json.dumps(extras)

    def set_extra_json_key(self, key: str, value: Any) -> None:
        extra = self.extra
        extra[key] = value
        self.extra_json = json.dumps(extra)

    @validates("extra_json")
    def ensure_extra_json_is_not_none(
        self,
        _: str,
        value: Optional[dict[str, Any]],
    ) -> Any:
        if value is None:
            return "{}"
        return value


class CertificationMixin:
    """Mixin to add extra certification fields"""

    extra = sa.Column(sa.Text, default="{}")

    def get_extra_dict(self) -> dict[str, Any]:
        try:
            return json.loads(self.extra)
        except (TypeError, json.JSONDecodeError):
            return {}

    @property
    def is_certified(self) -> bool:
        return bool(self.get_extra_dict().get("certification"))

    @property
    def certified_by(self) -> Optional[str]:
        return self.get_extra_dict().get("certification", {}).get("certified_by")

    @property
    def certification_details(self) -> Optional[str]:
        return self.get_extra_dict().get("certification", {}).get("details")

    @property
    def warning_markdown(self) -> Optional[str]:
        return self.get_extra_dict().get("warning_markdown")


def clone_model(
    target: Model,
    ignore: Optional[list[str]] = None,
    keep_relations: Optional[list[str]] = None,
    **kwargs: Any,
) -> Model:
    """
    Clone a SQLAlchemy model. By default will only clone naive column attributes.
    To include relationship attributes, use `keep_relations`.
    """
    ignore = ignore or []

    table = target.__table__
    primary_keys = table.primary_key.columns.keys()
    data = {
        attr: getattr(target, attr)
        for attr in list(table.columns.keys()) + (keep_relations or [])
        if attr not in primary_keys and attr not in ignore
    }
    data.update(kwargs)

    return target.__class__(**data)


# todo(hugh): centralize where this code lives
class QueryStringExtended(NamedTuple):
    applied_template_filters: Optional[list[str]]
    applied_filter_columns: list[ColumnTyping]
    rejected_filter_columns: list[ColumnTyping]
    labels_expected: list[str]
    prequeries: list[str]
    sql: str


class SqlaQuery(NamedTuple):
    applied_template_filters: list[str]
    applied_filter_columns: list[ColumnTyping]
    rejected_filter_columns: list[ColumnTyping]
    cte: Optional[str]
    extra_cache_keys: list[Any]
    labels_expected: list[str]
    prequeries: list[str]
    sqla_query: Select


class ExploreMixin:  # pylint: disable=too-many-public-methods
    """
    Allows any flask_appbuilder.Model (Query, Table, etc.)
    to be used to power a chart inside /explore
    """

    sqla_aggregations = {
        "COUNT_DISTINCT": lambda column_name: sa.func.COUNT(sa.distinct(column_name)),
        "COUNT": sa.func.COUNT,
        "SUM": sa.func.SUM,
        "AVG": sa.func.AVG,
        "MIN": sa.func.MIN,
        "MAX": sa.func.MAX,
    }
    fetch_values_predicate = None

    @property
    def type(self) -> str:
        raise NotImplementedError()

    @property
    def db_extra(self) -> Optional[dict[str, Any]]:
        raise NotImplementedError()

    def query(self, query_obj: QueryObjectDict) -> QueryResult:
        raise NotImplementedError()

    @property
    def database_id(self) -> int:
        raise NotImplementedError()

    @property
    def owners_data(self) -> list[Any]:
        raise NotImplementedError()

    @property
    def metrics(self) -> list[Any]:
        return []

    @property
    def uid(self) -> str:
        raise NotImplementedError()

    @property
    def is_rls_supported(self) -> bool:
        raise NotImplementedError()

    @property
    def cache_timeout(self) -> int:
        raise NotImplementedError()

    @property
    def column_names(self) -> list[str]:
        raise NotImplementedError()

    @property
    def offset(self) -> int:
        raise NotImplementedError()

    @property
    def main_dttm_col(self) -> Optional[str]:
        raise NotImplementedError()

    @property
    def always_filter_main_dttm(self) -> Optional[bool]:
        return False

    @property
    def dttm_cols(self) -> list[str]:
        raise NotImplementedError()

    @property
    def db_engine_spec(self) -> builtins.type["BaseEngineSpec"]:
        raise NotImplementedError()

    @property
    def database(self) -> "Database":
        raise NotImplementedError()

    @property
    def schema(self) -> str:
        raise NotImplementedError()

    @property
    def sql(self) -> str:
        raise NotImplementedError()

    @property
    def columns(self) -> list[Any]:
        raise NotImplementedError()

    def get_extra_cache_keys(self, query_obj: dict[str, Any]) -> list[Hashable]:
        raise NotImplementedError()

    def get_template_processor(self, **kwargs: Any) -> BaseTemplateProcessor:
        raise NotImplementedError()

    def get_fetch_values_predicate(
        self,
        template_processor: Optional[  # pylint: disable=unused-argument
            BaseTemplateProcessor
        ] = None,
    ) -> TextClause:
        return self.fetch_values_predicate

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
        filter_groups: dict[Union[int, str], list[TextClause]] = defaultdict(list)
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

    def _process_sql_expression(
        self,
        expression: Optional[str],
        database_id: int,
        schema: str,
        template_processor: Optional[BaseTemplateProcessor],
    ) -> Optional[str]:
        if template_processor and expression:
            expression = template_processor.process_template(expression)
        if expression:
            expression = validate_adhoc_subquery(
                expression,
                database_id,
                schema,
            )
            try:
                expression = sanitize_clause(expression)
            except QueryClauseValidationException as ex:
                raise QueryObjectValidationError(ex.message) from ex
        return expression

    def make_sqla_column_compatible(
        self, sqla_col: ColumnElement, label: Optional[str] = None
    ) -> ColumnElement:
        """Takes a sqlalchemy column object and adds label info if supported by engine.
        :param sqla_col: sqlalchemy column instance
        :param label: alias/label that column is expected to have
        :return: either a sql alchemy column or label instance if supported by engine
        """
        label_expected = label or sqla_col.name
        db_engine_spec = self.db_engine_spec
        # add quotes to tables
        if db_engine_spec.get_allows_alias_in_select(self.database):
            label = db_engine_spec.make_label_compatible(label_expected)
            sqla_col = sqla_col.label(label)
        sqla_col.key = label_expected
        return sqla_col

    def mutate_query_from_config(self, sql: str) -> str:
        """Apply config's SQL_QUERY_MUTATOR

        Typically adds comments to the query with context"""
        if sql_query_mutator := config["SQL_QUERY_MUTATOR"]:
            sql = sql_query_mutator(
                sql,
                security_manager=security_manager,
                database=self.database,
            )
        return sql

    @staticmethod
    def _apply_cte(sql: str, cte: Optional[str]) -> str:
        """
        Append a CTE before the SELECT statement if defined

        :param sql: SELECT statement
        :param cte: CTE statement
        :return:
        """
        if cte:
            sql = f"{cte}\n{sql}"
        return sql

    def get_query_str_extended(
        self, query_obj: QueryObjectDict, mutate: bool = True
    ) -> QueryStringExtended:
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

    def _normalize_prequery_result_type(
        self,
        row: pd.Series,
        dimension: str,
        columns_by_name: dict[str, "TableColumn"],
    ) -> Union[str, int, float, bool, str]:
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

        if isinstance(column_, dict):
            if (
                column_.get("type")
                and column_.get("is_temporal")
                and isinstance(value, str)
            ):
                sql = self.db_engine_spec.convert_dttm(
                    column_.get("type"), dateutil.parser.parse(value), db_extra=None
                )

                if sql:
                    value = self.db_engine_spec.get_text_clause(sql)
        else:
            if column_.type and column_.is_temporal and isinstance(value, str):
                sql = self.db_engine_spec.convert_dttm(
                    column_.type, dateutil.parser.parse(value), db_extra=db_extra
                )

                if sql:
                    value = self.text(sql)
        return value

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

    def exc_query(self, qry: Any) -> QueryResult:
        qry_start_dttm = datetime.now()
        query_str_ext = self.get_query_str_extended(qry)
        sql = query_str_ext.sql
        status = QueryStatus.SUCCESS
        errors = None
        error_message = None

        def assign_column_label(df: pd.DataFrame) -> Optional[pd.DataFrame]:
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

        try:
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
            error_message = utils.error_msg_from_exception(ex)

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

    def get_rendered_sql(
        self, template_processor: Optional[BaseTemplateProcessor] = None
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
        sql = sqlparse.format(sql.strip("\t\r\n; "), strip_comments=True)
        if not sql:
            raise QueryObjectValidationError(_("Virtual dataset query cannot be empty"))
        if len(sqlparse.split(sql)) > 1:
            raise QueryObjectValidationError(
                _("Virtual dataset query cannot consist of multiple statements")
            )
        return sql

    def text(self, clause: str) -> TextClause:
        return self.db_engine_spec.get_text_clause(clause)

    def get_from_clause(
        self, template_processor: Optional[BaseTemplateProcessor] = None
    ) -> tuple[Union[TableClause, Alias], Optional[str]]:
        """
        Return where to select the columns and metrics from. Either a physical table
        or a virtual table with it's own subquery. If the FROM is referencing a
        CTE, the CTE is returned as the second value in the return tuple.
        """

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
            sa.table(self.db_engine_spec.cte_alias)
            if cte
            else TextAsFrom(self.text(from_sql), []).alias(VIRTUAL_TABLE_ALIAS)
        )

        return from_clause, cte

    def adhoc_metric_to_sqla(
        self,
        metric: AdhocMetric,
        columns_by_name: dict[str, "TableColumn"],  # pylint: disable=unused-argument
        template_processor: Optional[BaseTemplateProcessor] = None,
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
            sqla_column = sa.column(column_name)
            sqla_metric = self.sqla_aggregations[metric["aggregate"]](sqla_column)
        elif expression_type == utils.AdhocMetricExpressionType.SQL:
            expression = self._process_sql_expression(
                expression=metric["sqlExpression"],
                database_id=self.database_id,
                schema=self.schema,
                template_processor=template_processor,
            )
            sqla_metric = literal_column(expression)
        else:
            raise QueryObjectValidationError("Adhoc metric expressionType is invalid")

        return self.make_sqla_column_compatible(sqla_metric, label)

    @property
    def template_params_dict(self) -> dict[Any, Any]:
        return {}

    @staticmethod
    def filter_values_handler(  # pylint: disable=too-many-arguments
        values: Optional[FilterValues],
        operator: str,
        target_generic_type: utils.GenericDataType,
        target_native_type: Optional[str] = None,
        is_list_target: bool = False,
        db_engine_spec: Optional[
            builtins.type["BaseEngineSpec"]
        ] = None,  # fix(hughhh): Optional[Type[BaseEngineSpec]]
        db_extra: Optional[dict[str, Any]] = None,
    ) -> Optional[FilterValues]:
        if values is None:
            return None

        def handle_single_value(value: Optional[FilterValue]) -> Optional[FilterValue]:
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

    def get_query_str(self, query_obj: QueryObjectDict) -> str:
        query_str_ext = self.get_query_str_extended(query_obj)
        all_queries = query_str_ext.prequeries + [query_str_ext.sql]
        return ";\n\n".join(all_queries) + ";"

    def _get_series_orderby(
        self,
        series_limit_metric: Metric,
        metrics_by_name: dict[str, "SqlMetric"],
        columns_by_name: dict[str, "TableColumn"],
        template_processor: Optional[BaseTemplateProcessor] = None,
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

    def adhoc_column_to_sqla(
        self,
        col: "AdhocColumn",  # type: ignore
        force_type_check: bool = False,
        template_processor: Optional[BaseTemplateProcessor] = None,
    ) -> ColumnElement:
        raise NotImplementedError()

    def _get_top_groups(
        self,
        df: pd.DataFrame,
        dimensions: list[str],
        groupby_exprs: dict[str, Any],
        columns_by_name: dict[str, "TableColumn"],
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

    def dttm_sql_literal(self, dttm: datetime, col: "TableColumn") -> str:
        """Convert datetime object to a SQL expression string"""

        sql = (
            self.db_engine_spec.convert_dttm(col.type, dttm, db_extra=self.db_extra)
            if col.type
            else None
        )

        if sql:
            return sql

        tf = col.python_date_format

        # Fallback to the default format (if defined).
        if not tf and self.db_extra:
            tf = self.db_extra.get("python_date_format_by_column_name", {}).get(
                col.column_name
            )

        if tf:
            if tf in {"epoch_ms", "epoch_s"}:
                seconds_since_epoch = int(dttm.timestamp())
                if tf == "epoch_s":
                    return str(seconds_since_epoch)
                return str(seconds_since_epoch * 1000)
            return f"'{dttm.strftime(tf)}'"

        return f"""'{dttm.strftime("%Y-%m-%d %H:%M:%S.%f")}'"""

    def get_time_filter(  # pylint: disable=too-many-arguments
        self,
        time_col: "TableColumn",
        start_dttm: Optional[sa.DateTime],
        end_dttm: Optional[sa.DateTime],
        time_grain: Optional[str] = None,
        label: Optional[str] = "__time",
        template_processor: Optional[BaseTemplateProcessor] = None,
    ) -> ColumnElement:
        col = (
            time_col.get_timestamp_expression(
                time_grain=time_grain,
                label=label,
                template_processor=template_processor,
            )
            if time_grain
            else self.convert_tbl_column_to_sqla_col(
                time_col, label=label, template_processor=template_processor
            )
        )

        l = []
        if start_dttm:
            l.append(
                col
                >= self.db_engine_spec.get_text_clause(
                    self.dttm_sql_literal(start_dttm, time_col)
                )
            )
        if end_dttm:
            l.append(
                col
                < self.db_engine_spec.get_text_clause(
                    self.dttm_sql_literal(end_dttm, time_col)
                )
            )
        return and_(*l)

    def process_period_data(
            self,
            period_data: list[str],
            period_type: str
    ) -> list[utils.SelectorOptions]:
        """
        Process a column containing period values and determine available periods.

        :param period_column: The name of the column containing period values.
        :param data: DataFrame containing the period column.
        :param period_type: The type of period ('W' for weekly, 'R' for monthly).
        :return: A list of SelectorOptions with available periods.
        """
        # Extract and sort unique periods
        periods = sorted(set(filter(None, map(self.parse_timestamp, period_data))))

        if not periods:
            return []

        # Determine the earliest and latest periods
        earliest_period = min(periods)
        latest_period = max(periods)

        options = self.compute_period_availability(
            earliest_period=earliest_period,
            latest_period=latest_period,
            period_type=period_type
        )
        return [utils.SelectorOptions(**opt) for opt in options]

    def compute_period_availability(
            self,
            earliest_period: datetime,
            latest_period: datetime,
            period_type: str
    ) -> list[dict]:
        """
        Compute available period options based on earliest and latest periods.

        :param earliest_period: The earliest available period.
        :param latest_period: The latest available period.
        :param period_type: The type of period ('W' for weekly, 'R' for monthly).
        :return: A list of dictionaries with period options and their availability.
        :raises ValueError: If period_type is invalid.
        """

        if period_type not in ["W", "R"]:
            raise ValueError(f"Invalid period_type: {period_type}. Must be 'W' or 'R'.")

        unit = "weeks" if period_type == "W" else "months" # единицы измерения периода
        options = []
        for key, definition in PERIOD_DEFINITIONS.items():

            if definition["unit"] != unit:
                continue # например, если period_type == "R", то пропускаем все, кроме unit = "months"

            offset = definition["offset"] # сколько месяцев/недель отсчитывать от последнего периода

            if offset is not None:
                cutoff_date = latest_period - relativedelta(**{unit: offset})
            else:  # YTD
                cutoff_date = datetime(latest_period.year, 1, 1)

            available = earliest_period <= cutoff_date
            options.append({
                "value": key,
                "label": definition["label"],
                "available": available
            })

        return options

    def convert_period(self, period: str) -> str:
        """
        Convert period from 'X YYYY MM' format to 'YYYYXMM' format

        Examples:
        'M 2024 09' -> '2024M09'
        'W 2024 02' -> '2024W02'

        Args:
            period (str): Input period string

        Returns:
            str: Converted period string
        """
        # Split the period string
        parts = period.split()

        # Ensure the input is in the expected format
        if len(parts) != 3:
            raise ValueError(f"Invalid period format: '{period}'. Expected format: 'X YYYY WW' (e.g., 'W 2023 01')")

        # Rearrange to desired format
        return f"{parts[1]}{parts[0]}{parts[2]}"

    def generate_period_selector(
        self,
        rls_restriction: dict = None,
        period_df: pd.DataFrame = None,
    ) -> utils.Selector:
        """
        Generate a selector based on periods.
        Direct SQLAlchemy select from physical table period_order.
        """
        if period_df is not None:
            df = period_df
        else:
            # ограничение доступа к данным селекторов по order_id при наличии rls_restriction
            rls_column = None
            rls_value = None
            if rls_restriction and isinstance(rls_restriction, dict):
                rls_column = rls_restriction.get("column")
                rls_value = rls_restriction.get("value")

            period_order_tbl = sa.table(PERIOD_ORDER_TABLE_NAME)
            period_order_tbl.schema = self.schema

            res_columns = [
                sa.column(col).label(col.upper()) for col in PERIOD_ORDER_SELECTOR_COLUMNS
            ]

            if rls_column and rls_value:
                filter_col = sa.column(rls_column)
                if isinstance(rls_value, (list, tuple, set)):
                    rls_filter = filter_col.in_(rls_value)
                else:
                    rls_filter = filter_col == rls_value
            else:
                rls_filter = sa.true()

            qry = (
                sa.select(*res_columns)
                .select_from(period_order_tbl)
                .where(rls_filter)
            )

            with self.database.get_sqla_engine_with_context() as engine:
                logger.info("generate_period_selector: %s", qry.compile(dialect=engine.dialect, compile_kwargs={"literal_binds": True}))
                with engine.connect() as conn:
                    res = conn.execute(qry)
                    df = pd.DataFrame(
                        res.fetchall(),
                        columns=[col.upper() for col in PERIOD_ORDER_SELECTOR_COLUMNS],
                    )

            df = df.replace({np.nan: None})

        if df is None or df.empty:
            logger.warning(
                "Empty period selector after RLS filter: rls_restriction=%s, datasource_id=%s",
                rls_restriction,
                self.id,
            )
            return utils.Selector(
                type_selector="Period",
                label_selector="Период",
                selected_period=NO_SELECTOR,
                avaliable_periods=[],
                period_type=None,
                custom_periods=[],
                rls_restriction=rls_restriction,
            )

        # Получаем тип периода из первой строки
        try:
            period_type = df[PER_TAG_COLUMN].iloc[0][0]  # например, 'W' из 'W2020015'
        except (IndexError, KeyError, TypeError) as e:
            raise ValueError(f"Unable to determine period type from column {PER_TAG_COLUMN}: {e}")

        options = self.process_period_data(
            df[PERIOD_COLUMN_NAME.upper()].to_list(),
            period_type=period_type
        )

        # sort periods by date in ascending order
        df["parsed_date"] = df[PERIOD_COLUMN_NAME.upper()].apply(self.parse_timestamp)
        df = df.sort_values(by="parsed_date")

        default_period = "last_52_week" if period_type == "W" else "last_12_month"
        fallback_period = "last_week" if period_type == "W" else "last_month"

        # проверяем доступность дефолтного периода в options
        is_default_available = False
        for period_option in options:
            if period_option["value"] == default_period and period_option["available"]:
                is_default_available = True
                break

        # если дефолтный период доступен — проверяем, есть ли для него хотя бы один период сравнения
        is_comparison_available = False
        if is_default_available:
            parsed_dates = df["parsed_date"].dropna()
            available_comparison_periods = self._build_available_comparison_periods(
                df=df,
                latest_period=parsed_dates.max(),
                earliest_period=parsed_dates.min(),
                period_type=period_type,
            )
            for comparison_period in available_comparison_periods:
                if comparison_period["period"] == default_period:
                    # проверяем только PREVIOUS [1], так как он ближе и нужен хотя бы один из 2х периодов сравнения
                    is_comparison_available = comparison_period["comparisons"][1]["available"]
                    break

        selected_period = default_period if (is_default_available and is_comparison_available) else fallback_period

        periods = df[PERIOD_COLUMN_NAME.upper()].dropna().unique().tolist()

        # приводим периоды к формату 'YYYYXMM'
        converted_periods = [self.convert_period(period) for period in periods]

        return utils.Selector(
            type_selector="Period",
            label_selector="Период",
            selected_period=selected_period,
            avaliable_periods=options or [],
            period_type=period_type,
            custom_periods=converted_periods,
            rls_restriction=rls_restriction # на время, чтобы понимать, какой одер принимается из сессии
        )

    def _fetch_from_physical_table(
        self,
        table_name: str,
        column_names: list[str],
        filters: dict = None,
        order_by: str = None,
        order_ascending: bool = True,
        schema: str = None,
    ) -> pd.DataFrame:
        """Прямой select из физической таблицы ClickHouse, без метаданных датасета."""
        tbl = sa.table(table_name)
        tbl.schema = schema if schema else self.schema

        res_columns = [sa.column(col.lower()).label(col.upper()) for col in column_names]

        qry = sa.select(*res_columns).select_from(tbl)

        if filters:
            for col, val in filters.items():
                filter_col = sa.column(col.lower())
                if isinstance(val, (list, tuple, set)):
                    qry = qry.where(filter_col.in_(val))
                else:
                    qry = qry.where(filter_col == val)

        if order_by:
            order_col = sa.column(order_by.lower())
            qry = qry.order_by(order_col.asc() if order_ascending else order_col.desc())

        with self.database.get_sqla_engine_with_context() as engine:
            logger.info(
                "_fetch_from_physical_table[%s]: %s",
                table_name,
                qry.compile(dialect=engine.dialect, compile_kwargs={"literal_binds": True}),
            )
            with engine.connect() as conn:
                res = conn.execute(qry)
                df = pd.DataFrame(
                    res.fetchall(),
                    columns=[col.upper() for col in column_names],
                )

        df = df.replace({np.nan: None})
        return df
        
    def data_for_columns_upper(
        self,
        column_names: list[str],
        limit: int = None,
        denormalize_columns: bool = False,
        filters: dict = None,
        order_by: str = None,
        order_ascending: bool = True,
    ) -> pd.DataFrame:
        """
        Fetch values for multiple columns and return a DataFrame.

        :param column_names: List of column names to fetch.
        :param limit: Maximum number of rows to fetch.
        :param denormalize_columns: Whether to denormalize column names.
        :param filters: dict {column: value} — фильтры для выборки.
        :param order_by: Имя столбца для сортировки.
        :param order_ascending: True — сортировка по возрастанию, False — по убыванию.
        :return: A DataFrame with values for the specified columns.
        """
        import time

        db_dialect = self.database.get_dialect()

        # Denormalize column names if required
        column_names_ = [
            (
                self.database.db_engine_spec.denormalize_name(db_dialect, col)
                if denormalize_columns else col
            ).upper()
            for col in column_names
        ]

        # Build a map of available columns (uppercase for consistency)
        cols = {col.column_name.upper(): col for col in self.columns}

        # Validate and retrieve the target columns
        target_cols = [cols[col_name] for col_name in column_names_ if col_name in cols]
        if len(target_cols) != len(column_names):
            missing = set(column_names) - set(cols.keys())
            raise ValueError(f"Columns not found in dataset: {missing}")

        tp = self.get_template_processor()
        tbl, cte = self.get_from_clause(tp)

        # Build the SQLAlchemy query
        qry = (
            sa.select([
                target_col.get_sqla_col(template_processor=tp).label(col_name)
                for target_col, col_name in zip(target_cols, column_names_)
            ])
            .select_from(tbl)
        )
        if filters:
            for col, val in filters.items():
                colname = column(col)
                if isinstance(val, (list, tuple, set)):
                    qry = qry.where(colname.in_(val))
                else:
                    qry = qry.where(colname == val)

        if order_by:
            colname = column(order_by)
            if order_ascending:
                qry = qry.order_by(colname.asc())
            else:
                qry = qry.order_by(colname.desc())

        if limit:
            qry = qry.limit(limit)

        if self.fetch_values_predicate:
            qry = qry.where(self.get_fetch_values_predicate(template_processor=tp))


        with self.database.get_sqla_engine_with_context() as engine:
            with engine.connect() as conn:
                #logger.info("qry: %s", qry.compile(dialect=engine.dialect, compile_kwargs={"literal_binds": True}))
                # Stream results to avoid memory issues
                conn = conn.execution_options(stream_results=True)
                res = conn.execute(qry)

                columns = res.keys()

                list_of_chunks = []

                while True:
                    batch = res.fetchmany(10000)

                    if not batch:
                        break

                    chunk_df = pd.DataFrame(batch, columns=columns)

                    list_of_chunks.append(chunk_df)

                if list_of_chunks:
                    df = pd.concat(list_of_chunks, ignore_index=True)
                else:
                    df = pd.DataFrame(columns=columns)

                # Replace NaN with None to ensure JSON serializability
                df = df.replace({np.nan: None})

                return df

    def generate_comparison_period_selector(
        self,
        rls_restriction: dict = None,
        period_df: pd.DataFrame = None,
    ) -> utils.Selector:
        """
        Generate a selector based on market data.
        Direct SQLAlchemy select from physical table period_order.
        """
        if period_df is not None:
            df = period_df
        else:
            rls_column = None
            rls_value = None
            if rls_restriction and isinstance(rls_restriction, dict):
                rls_column = rls_restriction.get("column")
                rls_value = rls_restriction.get("value")

            period_order_tbl = sa.table(PERIOD_ORDER_TABLE_NAME)
            period_order_tbl.schema = self.schema

            res_columns = [
                sa.column(col).label(col.upper()) for col in PERIOD_ORDER_SELECTOR_COLUMNS
            ]

            if rls_column and rls_value:
                filter_col = sa.column(rls_column)
                if isinstance(rls_value, (list, tuple, set)):
                    rls_filter = filter_col.in_(rls_value)
                else:
                    rls_filter = filter_col == rls_value
            else:
                rls_filter = sa.true()

            qry = (
                sa.select(*res_columns)
                .select_from(period_order_tbl)
                .where(rls_filter)
            )

            with self.database.get_sqla_engine_with_context() as engine:
                logger.info("generate_comparison_perios_selector: %s", qry.compile(dialect=engine.dialect, compile_kwargs={"literal_binds": True}))
                with engine.connect() as conn:
                    res = conn.execute(qry)
                    df = pd.DataFrame(
                        res.fetchall(),
                        columns=[col.upper() for col in PERIOD_ORDER_SELECTOR_COLUMNS],
                    )

            df = df.replace({np.nan: None})

        if df is None or df.empty:
            logger.warning(
                "Empty comparison period selector after RLS filter: rls_restriction=%s, datasource_id=%s",
                rls_restriction,
                self.id,
            )
            return utils.Selector(
                type_selector="Comparison_period",
                label_selector="Период Сравнения",
                selected_comparison_period=NO_SELECTOR,
                available_comparison_period=[],
            )

        # Получаем тип периода из первой строки
        try: #comp_p change
            period_type = df[PER_TAG_COLUMN].iloc[0][0]  # например, 'W' из 'W2020015'
        except (IndexError, KeyError, TypeError) as e:
            raise ValueError(f"Unable to determine period type from column {PER_TAG_COLUMN}: {e}")

        # if period_type == "W":
        #     ANALOGOUS_PERIOD = ANALOGOUS_PERIOD_WEEKS
        #     COMPARISON_PERIOD_DEFINITIONS = COMPARISON_PERIOD_DEFINITIONS_W
        #     time_unit = "weeks"
        # else:
        #     ANALOGOUS_PERIOD = ANALOGOUS_PERIOD_MONTHS
        #     COMPARISON_PERIOD_DEFINITIONS = COMPARISON_PERIOD_DEFINITIONS_M
        #     time_unit = "months"

        # список дат в формате: [Timestamp('2023-10-01 00:00:00'), Timestamp('2023-11-01 00:00:00')...]
        periods = sorted(set(filter(None, map(self.parse_timestamp, df[PERIOD_COLUMN_NAME.upper()].to_list()))))

        # минимальная и максимальная даты в списке
        earliest_period = min(periods)
        latest_period = max(periods)

        available_comparison_period = self._build_available_comparison_periods(
            df=df,
            latest_period=latest_period,
            earliest_period=earliest_period,
            period_type=period_type,
        )

        return utils.Selector(
            type_selector="Comparison_period",
            label_selector="Период Сравнения",
            selected_comparison_period = "analogous_period_last_year",
            available_comparison_period=available_comparison_period,
        )

    def _build_available_comparison_periods(
        self,
        df: pd.DataFrame,
        latest_period: datetime,
        earliest_period: datetime,
        period_type: str,
    ) -> list[dict]:

        if period_type == "W":
            ANALOGOUS_PERIOD = ANALOGOUS_PERIOD_WEEKS
            COMPARISON_PERIOD_DEFINITIONS = COMPARISON_PERIOD_DEFINITIONS_W
            time_unit = "weeks"
        else:
            ANALOGOUS_PERIOD = ANALOGOUS_PERIOD_MONTHS
            COMPARISON_PERIOD_DEFINITIONS = COMPARISON_PERIOD_DEFINITIONS_M
            time_unit = "months"

        # словарь с датами для проверки
        date_checks = {}
        for period_key, offset in COMPARISON_PERIOD_DEFINITIONS.items():
            if period_key != "YTD":
                # определяем аргументы отступа для расчета начала периода для relativedelta
                kwargs_base = {time_unit: offset}
                kwargs_previous = {time_unit: offset + (offset + 1)}
                kwargs_analogous = {time_unit: offset + ANALOGOUS_PERIOD}

                date_checks[offset] = {
                    'base': latest_period - relativedelta(**kwargs_base), # начало периода
                    'previous': latest_period - relativedelta(**kwargs_previous), # начало предыдущего периода
                    'analogous': latest_period - relativedelta(**kwargs_analogous) # начало аналогичного периода
                }
            else:
                # вычисляем начало года
                if period_type == "W":
                    # Для недель находим первую неделю года из доступных периодов
                    # вместо использования даты 1 января
                    year = latest_period.year
                    # Фильтруем периоды текущего года
                    year_periods = df[
                        df[PERIOD_COLUMN_NAME.upper()].str.startswith(f'W {year}')
                    ][PERIOD_COLUMN_NAME.upper()].tolist()
                    
                    if year_periods:
                        try:
                            # Находим период с минимальным номером недели
                            # Формат: "W YYYY NN", где NN - номер недели
                            first_week_period = min(
                                year_periods,
                                key=lambda p: int(p.split()[2]) if len(p.split()) >= 3 else float('inf')
                            )
                            # Парсим дату первой недели года
                            ytd_start = self.parse_timestamp(first_week_period)
                        except (ValueError, IndexError, AttributeError):
                            # Если не удалось распарсить или найти первую неделю, используем 1 января как fallback
                            ytd_start = datetime(year, 1, 1)
                    else:
                        # Если нет периодов текущего года, используем 1 января
                        ytd_start = datetime(year, 1, 1)
                    
                    time_passed = (latest_period - ytd_start).days // 7 # сколько недель прошло в текущем году
                    kwargs_previous = {"weeks": time_passed + 1} # начало предыдущего периода
                    kwargs_analogous = {"weeks": ANALOGOUS_PERIOD} # начало аналогичного периода
                else:
                    # Для месяцев используем 1 января как обычно
                    ytd_start = datetime(latest_period.year, 1, 1)
                    time_passed = latest_period.month - ytd_start.month # сколько месяцев прошло в текущем году
                    kwargs_previous = {"months": time_passed + 1} # начало предыдущего периода
                    kwargs_analogous = {"months": ANALOGOUS_PERIOD} # начало аналогичного периода

                # вычисляем начало предыдущего периода
                previous_start = ytd_start - relativedelta(**kwargs_previous)

                # записываем в словарь
                date_checks["YTD"] = {
                    'base': ytd_start, # начало текущего года (для недель - первая неделя, для месяцев - 1 января)
                    'previous': previous_start, # начало предыдущего периода
                    'analogous': ytd_start - relativedelta(**kwargs_analogous) # начало аналогичного периода
                }

        available_comparison_period = []
        for key, offset in COMPARISON_PERIOD_DEFINITIONS.items():
            if key != "YTD":
                dates = date_checks[offset]
            else:
                dates = date_checks["YTD"]
                
                if period_type == "W":
                    key = f'{key}_week'
                else:
                    key = f'{key}_month'

            # если "Период" больше или равен минимальной дате, то добавляем в список
            if dates['base'] >= earliest_period:
                available_comparison_period.append({
                    "period": key,
                    "comparisons": [
                        {
                            **COMPARISON_PERIOD_TYPES['ANALOGOUS'],
                            "available": earliest_period <= dates['analogous']
                        },
                        {
                            **COMPARISON_PERIOD_TYPES['PREVIOUS'],
                            "available": earliest_period <= dates['previous']
                        }
                    ]
                })

        return available_comparison_period

    def generate_market_selector(
        self,
        rls_restriction: dict = None,
        requested_selectors: list[str] = None,
    ) -> utils.Selector:
        """
        Generate a data for two market selectors based on market data.
        Direct SQLAlchemy select from physical table market_order.
        """

        # Получаем данные для заданных колонок, сортируем по display_order в SQL
        rls_column = None
        rls_value = None
        if rls_restriction and isinstance(rls_restriction, dict):
            rls_column = rls_restriction.get("column")
            rls_value = rls_restriction.get("value")

        # Прямая ссылка на физическую таблицу
        market_order_tbl = sa.table(MARKET_ORDER_TABLE_NAME)
        market_order_tbl.schema = self.schema

        res_columns = [
            sa.column(col).label(col.upper()) for col in MARKET_ORDER_SELECTOR_COLUMNS
        ]

        if rls_column and rls_value:
            filter_col = sa.column(rls_column)
            if isinstance(rls_value, (list, tuple, set)):
                rls_filter = filter_col.in_(rls_value)
            else:
                rls_filter = filter_col == rls_value
        else:
            rls_filter = sa.true()

        qry = (
            sa.select(*res_columns)
            .select_from(market_order_tbl)
            .where(rls_filter)
            .order_by(sa.asc(sa.column("mkt_display_order")))
        )

        with self.database.get_sqla_engine_with_context() as engine:
            logger.info("generate_market_selector: %s", qry.compile(dialect=engine.dialect, compile_kwargs={"literal_binds": True}))
            with engine.connect() as conn:
                res = conn.execute(qry)
                df_market = pd.DataFrame(
                    res.fetchall(),
                    columns=[col.upper() for col in MARKET_ORDER_SELECTOR_COLUMNS],
                )

        df_market = df_market.replace({np.nan: None})

        df_market_filtered = df_market

        OUTPUT_COLUMNS = [col for col in df_market_filtered.columns if col != MKT_DISPLAY_ORDER_COLUMN and (not rls_column or col != rls_column.upper())]

        # Удаляем дубликаты по всем колонкам Рынка, кроме mkt_name
        # Данные уже отсортированы в SQL, поэтому после дедупликации порядок сохранится
        df_market_no_dupes = df_market_filtered.drop_duplicates(
            subset=[col for col in df_market_filtered.columns if col != MKT_NAME_COLUMN and (not rls_column or col != rls_column.upper())]
        )

        # Определяем, какие селекторы запрашиваются
        has_market = requested_selectors and "Market" in requested_selectors
        has_100_market = requested_selectors and "100_Market" in requested_selectors

        # Выбираем первые 3 строки (данные уже отсортированы в SQL)
        nsmallest = df_market_no_dupes.head(3)

        available_markets = df_market_no_dupes[OUTPUT_COLUMNS].to_dict(orient='records')

        # Если у ордера нет рынков, возвращаем пустые значения
        if nsmallest.empty:
            logger.warning(
                "Empty market selector after RLS filter: rls_restriction=%s, requested_selectors=%s, datasource_id=%s",
                rls_restriction,
                requested_selectors,
                self.id,
            )
            empty_market_selector = utils.Selector(
                type_selector="Market",
                label_selector="Рынок",
                selected_markets=[],
                available_markets=[],
            )
            empty_market_100_selector = utils.Selector(
                type_selector="100_Market",
                label_selector="100% Рынок",
                selected_markets_100={},
                available_markets_100=[],
            )
            return empty_market_selector, empty_market_100_selector

        # Логика выбора значений по умолчанию
        if has_market and not has_100_market:
            # Только Рынок: первая строка
            selected_rows = nsmallest.iloc[0:1]
        else:
            # Все остальные случаи: 2-я и 3-я строки
            selected_rows = nsmallest.iloc[1:3]

        # 100% Рынок всегда первая строка
        selected_row_100 = nsmallest.iloc[0]

        selected_markets = selected_rows[OUTPUT_COLUMNS].to_dict(orient='records')
        selected_markets_100 = selected_row_100[OUTPUT_COLUMNS].to_dict()

        market_selector = utils.Selector(
            type_selector="Market",
            label_selector="Рынок",
            selected_markets=selected_markets,
            available_markets=available_markets,
        )

        market_100_selector = utils.Selector(
            type_selector="100_Market",
            label_selector="100% Рынок",
            selected_markets_100=selected_markets_100,
            available_markets_100=available_markets,
        )

        return market_selector, market_100_selector


    def generate_product_selector(
        self,
        rls_restriction: dict = None,
        requested_selectors: list[str] = None,
    ) -> utils.Selector:
        """
        Generate two selectors based on product data from specified columns.

        :param rls_restriction: Dictionary containing rls_restriction.
        :return: A Selector object.
        """

        # Фильтры
        rls_value = None
        if rls_restriction and isinstance(rls_restriction, dict):
            rls_value = rls_restriction.get("value")

        # Прямые ссылки на физические таблицы — без виртуального датасета и его JOIN
        product_order_tbl = sa.table(PRODUCT_ORDER_TABLE_NAME)
        product_order_tbl.schema = self.schema

        # SELECT с алиасами, совместимыми с PRODUCT_ORDER_SELECTOR_COLUMNS и остальным кодом
        res_columns = [
            sa.column(col).label("prod_hier_level") if col == "hier_num" else sa.column(col)
            for col in PRODUCT_ORDER_SELECTOR_COLUMNS
        ]

        # Подзапрос: iddb из orders по order_id — возвращает маленький список
        if rls_value is not None:
            order_id_values = rls_value if isinstance(rls_value, (list, tuple, set)) else [rls_value]
            order_id_filter = sa.column("order_id").in_(order_id_values)
        else:
            order_id_filter = sa.true()

        # Добавляем столбец _source для идентификации источника запроса
        res_columns_q1 = res_columns + [sa.literal(1).label("_source")]
        res_columns_q2 = res_columns + [sa.literal(2).label("_source")]

        # Создаем оптимизированный запрос с UNION для получения всех нужных данных за один раз
        # Запрос 1: первые 3 строки по display_order (для 100% Продукт и fallback)
        qry1 = (
            sa.select(*res_columns_q1)
            .select_from(product_order_tbl)
            .where(order_id_filter)
            .order_by(sa.asc(sa.column(PROD_DISPLAY_ORDER_COLUMN.lower())))
            .limit(3)
        )

        # Запрос 2: продукты 2-го уровня первой иерархии (для селектора Продукт)
        qry2 = (
            sa.select(*res_columns_q2)
            .select_from(product_order_tbl)
            .where(order_id_filter)
            .where(sa.column(PROD_LEVEL_COLUMN.lower()) == 2)
            .where(sa.column(HIER_NUM_COLUMN.lower()) == 1)
            .order_by(sa.asc(sa.column(PROD_DISPLAY_ORDER_COLUMN.lower())))
            .limit(2)
        )

        # Объединяем запросы через UNION ALL
        combined_qry = sa.union_all(qry1, qry2)
        
        result = []
        with self.database.get_sqla_engine_with_context() as engine:
            #logger.info("combined_qry: %s", combined_qry.compile(dialect=engine.dialect, compile_kwargs={"literal_binds": True}))
            with engine.connect() as conn:
                res = conn.execute(combined_qry)
                result = [dict(row) for row in res]

        # Определяем, какие селекторы запрашиваются
        has_product = requested_selectors and "Product" in requested_selectors
        has_100_product = requested_selectors and "100_Product" in requested_selectors

        # Разделяем результаты: первые 3 строки (основной запрос) и продукты 2-го уровня
        main_result = []
        second_level_products = []

        for row in result:
            if row.get("_source") == 2:
                second_level_products.append(row)
            else:
                main_result.append(row)

        # Берем первые 3 строки из основного результата
        main_result = main_result[:3]

        # Убираем служебный маркер из всех строк
        for row_dict in main_result + second_level_products:
            row_dict.pop("_source", None)

        # Если нет данных по продуктам для выбранного ордера, вернем пустые значения
        if not main_result:
            logger.warning(
                "Empty product selector after RLS filter: rls_restriction=%s, requested_selectors=%s, datasource_id=%s",
                rls_restriction,
                requested_selectors,
                self.id,
            )
            empty_product_selector = (
                utils.Selector(
                    type_selector="Product",
                    label_selector="Продукт",
                    selected_products=[],
                    available_products=[],
                )
                if has_product
                else None
            )
            empty_product_100_selector = (
                utils.Selector(
                    type_selector="100_Product",
                    label_selector="100% Продукт",
                    selected_products_100={},
                    available_products_100=[],
                )
                if has_100_product
                else None
            )
            return empty_product_selector, empty_product_100_selector

        # Логика выбора значений по умолчанию согласно требованиям
        if has_product and has_100_product:
            # Если есть оба селектора: в 100% Продукт - первая строка,
            # а в Продукт - 1-я и 2-я строки на втором уровне первой иерархии
            selected_products_100 = main_result[0].copy()

            if len(second_level_products) >= 2:
                selected_products = second_level_products[:2]
            else:
                # Fallback: берём строки 1-2 из основного результата
                selected_products = main_result[1:3] if len(main_result) > 1 else main_result[:2]
        elif has_product and not has_100_product:
            # Если есть только селектор Продукт: подставляется первая строка
            selected_products = [main_result[0].copy()]
            selected_products_100 = None
        elif has_100_product and not has_product:
            # Если есть только селектор 100% Продукт: подставляется первая строка
            selected_products_100 = main_result[0].copy()
            selected_products = None
        else:
            # Fallback к старой логике, если не указаны селекторы
            selected_products_100 = main_result[0].copy()
            selected_products = main_result[1:3] if len(main_result) > 1 else main_result[:2]

        # Формируем селекторы
        product_selector = None
        product_100_selector = None

        if has_product:
            product_selector = utils.Selector(
                type_selector="Product",
                label_selector="Продукт",
                selected_products=selected_products,
                available_products=[],
            )

        if has_100_product:
            product_100_selector = utils.Selector(
                type_selector="100_Product",
                label_selector="100% Продукт",
                selected_products_100=selected_products_100,
                available_products_100=[],
            )

        return product_selector, product_100_selector

    def get_product_hierarchies(
        self,
        rls_restriction: dict = None,
    ) -> list[dict]:
        """
        Get product hierarchies from the database.

        :param rls_restriction: Dictionary containing rls_restriction.
        :return: List of dicts for product hierarchies.
        """

        # Фильтры
        rls_value = None
        if rls_restriction and isinstance(rls_restriction, dict):
            rls_value = rls_restriction.get("value")

        product_order_tbl = sa.table(PRODUCT_ORDER_TABLE_NAME)
        product_order_tbl.schema = self.schema

        # iddb фильтр через subquery — то же что в generate_product_selector
        if rls_value is not None:
            order_id_values = rls_value if isinstance(rls_value, (list, tuple, set)) else [rls_value]
            order_id_filter = sa.column("order_id").in_(order_id_values)
        else:
            order_id_filter = sa.true()

        base_columns = [sa.column(col) for col in PRODUCT_ORDER_HIERARCHIES_COLUMNS]

        base_columns.extend([
            sa.case([(sa.column(PROD_LEVEL_COLUMN.lower()) == 1, sa.column(PROD_NAME_COLUMN.lower()))],
                    else_=sa.column(PROD_LEVEL_NAME_COLUMN.lower())).label(PROD_LEVEL_NAME_MOD),
            sa.case([(sa.column(PROD_LEVEL_COLUMN.lower()) == 1, sa.column(PROD_NAME_COLUMN.lower()))],
                    else_=sa.null()).label(PROD_NAME_MOD),
        ])

        # Формируем основу SQLAlchemy запроса
        base_qry = (
            sa.select(*base_columns)
            .select_from(product_order_tbl)
            .where(order_id_filter)
        )

        # создаем CTE
        product_filtered_cte = base_qry.cte("product_filtered_cte")

        # находим все уникальные комбинации hier_num, prod_level, prod_level_name
        items_pre_cte = (
            sa.select(
                product_filtered_cte.c[HIER_NUM_COLUMN.lower()],
                product_filtered_cte.c[PROD_LEVEL_COLUMN.lower()],
                product_filtered_cte.c[PROD_LEVEL_NAME_MOD]
            )
            .group_by(
                product_filtered_cte.c[HIER_NUM_COLUMN.lower()],
                product_filtered_cte.c[PROD_LEVEL_COLUMN.lower()],
                product_filtered_cte.c[PROD_LEVEL_NAME_MOD]
            )
            .order_by(
                sa.asc(product_filtered_cte.c[HIER_NUM_COLUMN.lower()]),
                sa.asc(product_filtered_cte.c[PROD_LEVEL_COLUMN.lower()])
            )
            .cte("items_pre_cte")
        )

        # группируем по hier_num и создаем массив prod_level_name
        items_cte = (
            sa.select(
                items_pre_cte.c[HIER_NUM_COLUMN.lower()],
                sa.func.groupArray(items_pre_cte.c[PROD_LEVEL_NAME_MOD]).label("items")
            )
            .select_from(items_pre_cte)
            .group_by(items_pre_cte.c[HIER_NUM_COLUMN.lower()])
            .cte("items_cte")
        )

        # группируем по hier_num и создаем label и key
        labels_cte = (
            sa.select(
                product_filtered_cte.c[HIER_NUM_COLUMN.lower()],
                sa.func.min(product_filtered_cte.c[PROD_NAME_MOD]).label("label"),
                sa.cast(product_filtered_cte.c[HIER_NUM_COLUMN.lower()], sa.String).label("key")
            )
            .select_from(product_filtered_cte)
            .group_by(product_filtered_cte.c[HIER_NUM_COLUMN.lower()])
            .cte("labels_cte")
        )

        # собираем финальный запрос
        final_qry = (
            sa.select(
                labels_cte.c[HIER_NUM_COLUMN.lower()].label("value"),
                labels_cte.c["label"],
                labels_cte.c["key"],
                items_cte.c["items"]
            )
            .select_from(labels_cte)
            .join(
                items_cte,
                labels_cte.c[HIER_NUM_COLUMN.lower()] == items_cte.c[HIER_NUM_COLUMN.lower()]
            )
            .order_by(sa.asc(labels_cte.c[HIER_NUM_COLUMN.lower()]))
        )

        # выполняем запрос
        product_hierarchies = []
        with self.database.get_sqla_engine_with_context() as engine:
            with engine.connect() as conn:
                res = conn.execute(final_qry)
                product_hierarchies = [dict(row) for row in res]

        return product_hierarchies

    def get_product_attributes(
        self,
        products: list[dict],
        levels: list[str],
        rls_restriction: dict = None,
    ) -> list[dict]:
        """
        Для каждого продукта (prod_tag, hier_num) возвращает значения его предков
        на запрошенных уровнях иерархии, поднимаясь по parent_tag вверх.

        products: [{"prod_tag": "T1", "hier_num": 1}, ...]
        levels:   ["BRAND", "MANUFACTURER"]
        returns:  [{"fulldesc": "...", "BRAND": "...", "MANUFACTURER": None}, ...]
        """
        if not products:
            return []

        # имена уровней в SQL не попадают (сравниваются в памяти с hier_level_name),
        # поэтому достаточно санитарной проверки, что это непустые строки разумной длины
        for lvl in levels:
            if not isinstance(lvl, str) or not lvl.strip() or len(lvl) > 200:
                raise ValueError(f"Недопустимое имя уровня: {lvl!r}")

        schema = self.schema
        tbl = f"`{schema}`.`{PRODUCT_TABLE_NAME}`" if schema else f"`{PRODUCT_TABLE_NAME}`"
        order_tbl_ref = f"`{schema}`.`{ORDER_TABLE_NAME}`" if schema else f"`{ORDER_TABLE_NAME}`"

        # фильтр по заказу (RLS)
        rls_value = None
        if rls_restriction and isinstance(rls_restriction, dict):
            rls_value = rls_restriction.get("value")

        if rls_value is not None:
            iddb_values = rls_value if isinstance(rls_value, (list, tuple, set)) else [rls_value]
            iddb_list = ", ".join(str(int(v)) for v in iddb_values)
            rls_where = (
                f"p0.iddb IN (SELECT CAST(iddb AS UInt64) FROM {order_tbl_ref} "
                f"WHERE ord_id IN ({iddb_list}))"
            )
        else:
            rls_where = "1=1"

        # выбранные продукты как пары (hier_num, tag), без дублей
        selected = []
        seen_selected = set()
        for p in products:
            if p.get("prod_tag") is None or p.get("hier_num") is None:
                continue
            key = (int(p["hier_num"]), str(p["prod_tag"]))
            if key not in seen_selected:
                seen_selected.add(key)
                selected.append(key)
        if not selected:
            return []

        # Грузим дерево одним плоским SELECT-ом и поднимаемся по parent_tag уже в памяти,
        # вместо 8 hash-join в CH (как в korus_utils_no_joins). Минус тянем все узлы
        # нужных hier_num. Если упрёмся в память то можно не грузить всё дерево, а тянуть
        # только выбранные продукты и их предков батчами вверх (ценой нескольких запросов).
        hier_nums = sorted({hn for hn, _ in selected})
        hier_in = ", ".join(str(h) for h in hier_nums)
        load_sql = (
            f"SELECT p0.tag AS tag, p0.parent_tag AS parent_tag, p0.hier_num AS hier_num, "
            f"p0.hier_level_name AS hier_level_name, p0.fulldesc AS fulldesc\n"
            f"FROM {tbl} AS p0\n"
            f"WHERE {rls_where} AND p0.hier_num IN ({hier_in})"
        )

        # node[(hier_num, tag)] = (parent_tag, hier_level_name, fulldesc)
        nodes = {}
        with self.database.get_sqla_engine_with_context() as engine:
            with engine.connect() as conn:
                for row in conn.execute(sa.text(load_sql)):
                    r = dict(row)
                    key = (int(r["hier_num"]), str(r["tag"]))
                    if key not in nodes:
                        nodes[key] = (
                            str(r["parent_tag"] or ""),
                            r["hier_level_name"],
                            r["fulldesc"],
                        )

        level_set = set(levels)
        result = []
        for hier_num, prod_tag in selected:
            start = nodes.get((hier_num, prod_tag))
            if start is None:
                continue
            row = {"prod_tag": prod_tag, "fulldesc": start[2], "hier_num": hier_num}
            for lvl in levels:
                row[lvl] = None
            # подъём от самого узла вверх; на каждый уровень берём ближайшее совпадение
            cur_key = (hier_num, prod_tag)
            visited = set()
            while cur_key is not None and cur_key not in visited:
                visited.add(cur_key)
                node = nodes.get(cur_key)
                if node is None:
                    break
                parent_tag, level_name, fulldesc = node
                if level_name in level_set and row[level_name] is None:
                    row[level_name] = fulldesc
                if not parent_tag:
                    break
                cur_key = (hier_num, parent_tag)
            result.append(row)

        return result

    def get_product_soft_chars(
        self,
        products: list[dict],
        soft_chars: list[str],
        rls_restriction: dict = None,
    ) -> dict[str, dict[str, str]]:
        """
        Значения плавающих характеристик для выбранных продуктов.

        Parameters
        ----------
        products : list[dict]
            Список вида [{"prod_tag": "P000...", "hier_num": 1}, ...].
        soft_chars : list[str]
            Имена характеристик (char_name), выбранные пользователем.
        rls_restriction : dict, optional
            Ограничение по заказу, {"column": "order_id", "value": 10}.

        Returns
        -------
        dict[str, dict[str, str]]
            {prod_tag: {char_name: char_val_name}}
        """
        if not products or not soft_chars:
            return {}

        from superset.korus_plugin.korus_utils import KorusUtils

        prod_tags = list({str(p["prod_tag"]) for p in products if p.get("prod_tag")})
        if not prod_tags:
            return {}

        prod_db, schema = KorusUtils.get_product_order_db()
        soft_tbl = sa.table(SOFT_CHARS_ORDER_TABLE)
        soft_tbl.schema = schema

        qry = (
            sa.select(
                sa.column("prod_tag"),
                sa.column("char_name"),
                sa.column("char_val_name"),
            )
            .select_from(soft_tbl)
            .where(sa.column("prod_tag").in_(prod_tags))
            .where(sa.column("char_name").in_(soft_chars))
        )

        rls_value = (rls_restriction or {}).get("value")
        if rls_value is not None:
            qry = qry.where(sa.column("order_id") == rls_value)

        result: dict[str, dict[str, str]] = {}

        with prod_db.get_sqla_engine_with_context() as engine:
            with engine.connect() as conn:
                for row in conn.execute(qry):
                    r = dict(row)
                    tag = str(r["prod_tag"])
                    if tag not in result:
                        result[tag] = {}
                    result[tag][r["char_name"]] = r["char_val_name"]

        return result
    
    def generate_raiting_product_debug(
        self,
        column_names: list[str],
        count_product: int,
        fact: str,                        # 'U' | 'E' | 'V' ('box' | 'money' | 'kgl')
        indicator: str,                   # 'asc' | 'desc' ('best' | 'worst')
        selected_market: str,
        selected_period: list[str],
        mode: str,
        selected_options: dict[str, Any],
        rls_restriction: dict = None,
        denormalize_columns: bool = False,
    ) -> list[dict]:
        """
        Generate product rating based on filters and sorting.

        :param mode: advanced/basic
        :param column_names: List of column names to fetch.
        :param count_product: Number of products to return.
        :param fact: Metric by which to sort ('U', 'E', 'V').
        :param indicator: Sort order ('best'|'worst').
        :param selected_market: mkt_tag value to filter.
        :param selected_period: per_tag value to filter.
        :param selected_options: Optimized description for filtering products
        :param rls_restriction: Dictionary with RLS restriction.
        :param denormalize_columns: Whether to denormalize column names.
        :return: List of dicts for top products.
        """

        # Получение колонки факта
        fact_col = FACTS_COLUMNS_MAPPING[fact]

        # # Формирование колонк для результата
        # column_names_new = ["PROD_TAG", "FULLDESC", fact_col]

        # Фильтры
        filters = {}
        if rls_restriction and isinstance(rls_restriction, dict):
            rls_column = rls_restriction.get("column")
            rls_value = rls_restriction.get("value")
            if rls_column and rls_value:
                filters[rls_column] = rls_value
        else:
            rls_column = ''
        filters["per_tag"] = selected_period if selected_period else []
        filters["mkt_tag"] = selected_market if selected_market else []

        # Сортировка
        ascending = indicator == "worst"

        query: sa.sql.selectable.CompoundSelect = (
            self._generate_rating_product_cte_tags(
                mode, selected_options, rls_column, filters
            ).cte('prod_filter'))

        tp = self.get_template_processor()
        tbl, cte = self.get_from_clause(tp)
        res_columns: list
        filter_columns: list
        agg_columns: list
        if mode == 'advanced':
            res_columns = [
                column(col)
                for col in TARGET_DATASOURCE_COLUMNS_ADV['TARGET']
            ]
            filter_columns  = [
                column(col)
                for col in TARGET_DATASOURCE_COLUMNS_ADV['FILTERS']
            ]
            agg_columns = [
                column(col)
                for col in TARGET_DATASOURCE_COLUMNS_ADV['RATED']
                if col == fact_col
            ]
        else:
            res_columns = [
                column(col)
                for col in TARGET_DATASOURCE_COLUMNS_BASIC['TARGET']
            ]
            filter_columns  = [
                column(col)
                for col in TARGET_DATASOURCE_COLUMNS_BASIC['FILTERS']
            ]
            agg_columns = [
                column(col)
                for col in TARGET_DATASOURCE_COLUMNS_BASIC['RATED']
                if col == fact_col
            ]

        if len(tbl.c) == 0:
            tbl_schema = tbl.schema
            tbl = sa.table(tbl.name, * res_columns + filter_columns + agg_columns)
            tbl.schema = tbl_schema
        if mode == 'advanced':
            qry = sa.select(* res_columns) \
                .select_from(tbl) \
                .join(query, tbl.c.prod_tag == query.c.prod_tag)
            # print(qry)
            for col, val in filters.items():
                if isinstance(val, (list, tuple, set)):
                    qry = qry.where(getattr(tbl.c, col).in_(val))
                else:
                    qry = qry.where(getattr(tbl.c, col) == val)
            final_order = sa.func.sum(agg_columns[0])
            qry = qry \
                .group_by(*res_columns) \
                .order_by(final_order.asc() if ascending else final_order.desc()) \
                .limit(count_product)
        else:
            qry = sa.select(* [
                    query.c.prod_name,
                    sa.literal_column(f"groupArray({query.c.prod_tag})") \
                            .label('prod_tags')
                ]) \
                .select_from(tbl) \
                .join(query, tbl.c.prod_tag == query.c.prod_tag)
            # print(qry)
            for col, val in filters.items():
                if isinstance(val, (list, tuple, set)):
                    qry = qry.where(getattr(tbl.c, col).in_(val))
                else:
                    qry = qry.where(getattr(tbl.c, col) == val)
            final_order = sa.func.sum(agg_columns[0])
            qry = qry \
                .group_by(*[query.c.prod_name]) \
                .order_by(final_order.asc() if ascending else final_order.desc()) \
                .limit(count_product)

        # компилируем запрос
        with self.database.get_sqla_engine_with_context() as engine:
            sql = qry.compile(engine, compile_kwargs={'literal_binds': True})

        formatted_sql = sqlparse.format(str(sql), reindent=True)

        return formatted_sql

    @staticmethod
    def _generate_product_filters_cte_tags(
            mode: str,
            selected_options: dict[str, Any],
            rls_column: str,
            filters: dict[str, Any]
    ) -> sa.sql.selectable.CompoundSelect:
        """
        Copy of _generate_product_filters_cte_tags with little changes for  get product filters
        :param mode: basic/advanced
        :param selected_options: dict for filters hierarchy product
        :param rls_column: order_id?
        :param filters: list of filters
        :return: union all statement
        """

        from superset.connectors.sqla.models import SqlaTable
        from superset.utils.core import get_dataset_by_name

        dataset_id = get_dataset_by_name(SELECTOR_DATASOURCES.get("Product"))

        prod_ds: SqlaTable = db.session.query(SqlaTable).get(dataset_id)
        prod_ds.raise_for_access()

        tc: CTE
        # создаем CTE из датасета product2
        if prod_ds.is_virtual:
            tc = text(prod_ds.sql + "\n").columns(
                column("order_id", sa.BigInteger),
                column("prod_tag", sa.String),
                column("prod_name", sa.String),
                column("prod_short_name", sa.String),
                column("prod_parent_tag", sa.String),
                column("hier_num", sa.Integer),
                column("prod_level", sa.Integer),
                column("prod_level_name", sa.String)
            ).cte("src")
        else:
            cols = [
                prod_ds.c.order_id,
                prod_ds.c.prod_tag,
                prod_ds.c.prod_name,
                prod_ds.c.prod_short_name,
                prod_ds.c.prod_parent_tag,
                prod_ds.c.hier_num,
                prod_ds.c.prod_level,
                prod_ds.c.prod_level_name,
            ]
            tc = sa.select(* cols).cte(name="src")
        ctes: dict[str, sa.sql.selectable.CTE] = {}
        query: sa.sql.selectable.CompoundSelect
        level: int = 0
        # итерируемся по списку hierarchy, который содержит иерархии-словари с ключами: name, selected, reversedFilter, filteredNames
        for hie in selected_options['hierarchy']:
            level += 1
            cte_query = sa.select([tc]) # создаем CTE для текущего уровня
            if level == 1:
                # только для первого уровня, проверяем rls_column
                if rls_column == 'order_id':
                    cte_query = cte_query.where(
                        tc.c.order_id == filters['order_id']
                    )
                # и фильтруем по start_product_tag и prod_name
                start_product_tag = selected_options['start_product_tag']
                if start_product_tag:
                    cte_query = cte_query.where(
                        tc.c.prod_name == hie['name'],
                        tc.c.prod_tag == start_product_tag
                    )
                else:
                    # если start_product_tag не указан, то фильтруем только по prod_name
                    cte_query = cte_query.where(
                        tc.c.prod_name == hie['name']
                    )
            else:
                # со 2го уровня и ниже
                pcte = ctes['level_' + str(level - 1)] # получаем CTE предыдущего уровня
                # формируем CTE для текущего уровня
                # inner join src и CTE (level - 1) ON src.prod_parent_tag == pcte.prod_tag
                cte_query = (sa.select(tc).join(
                    pcte,
                    tc.c.prod_parent_tag == pcte.c.prod_tag
                )
                             .where(tc.c.prod_level_name == hie['name'])) # фильтруем по prod_level_name
                # если reversedFilter = true и пустые filteredNames, то пропускаем
                if hie['reversedFilter']:
                    if len(hie['filteredNames']) == 0:
                        pass
                    else:
                        # иначе фильтруем по prod_short_name not_in filteredNames
                        cte_query = cte_query.where(
                            sa.literal_column(f"splitByString('|-|', src.prod_name)[-1]", sa.String).not_in(hie['filteredNames'])
                        )
                else:
                    # если reversedFilter = false, то фильтруем по prod_short_name in filteredNames
                    cte_query = cte_query.where(
                        sa.literal_column(f"splitByString('|-|', src.prod_name)[-1]", sa.String).in_(hie['filteredNames'])
                    )
            # добавляем CTE для текущего уровня в словарь ctes
            ctes['level_' + str(level)] = cte_query.cte('level_' + str(level))
        parts: list[CTE] = []
        i: int = 0
        for hie in selected_options['hierarchy']:
            i += 1
            if hie["selected"]:
                cte_: sa.sql.selectable.CTE = ctes['level_' + str(i)]
                # если mode = advanced, то в CTE SELECT prod_tag, hier_level
                if mode == 'advanced':
                    parts.append(sa.select(* [
                        cte_.c.prod_tag,
                        sa.literal(i).label('hier_level')
                    ]))
                else:
                    # если mode = basic, то в CTE SELECT prod_tag, prod_name, hier_level
                    parts.append(sa.select(* [
                        cte_.c.prod_tag,
                        sa.literal_column(f"splitByString('|-|', level_{i}"
                                ".prod_name)[-1]", sa.String).label('prod_name'),
                        sa.literal(i).label('hier_level')
                    ]))
        if not parts:
            query = sa.select([tc.c.prod_tag]).where(False)
        else:
            query = sa.union_all(* parts)

        # делаем проход снизу-вверх на готовых ctes
        # убираем ненужные уровни из selected_options['hierarchy']
        hierarchy = selected_options['hierarchy']

        while hierarchy and len(hierarchy[-1]['filteredNames']) == 0:
            hierarchy.pop()
        # определяем уровень, с которого начинаем итерироваться
        level_max: int = len(hierarchy)

        # если уровней нет или фильтры только на самом верхнем уровне
        if level_max == 0 or level_max == 1:
            return query

        for level_idx, hie in enumerate(reversed(hierarchy)):
            current_level = level_max - level_idx

            # для последнего уровня
            if level_idx == 0:
                base_query = sa.select([
                    tc.c.prod_tag,
                    tc.c.prod_parent_tag,
                    sa.literal(current_level).label('hier_level'),
                ]).where(
                    tc.c.order_id == filters['order_id'],
                    tc.c.hier_num == selected_options['prod_hier_level'],
                    tc.c.prod_level == current_level
                )

                # если reversedFilter = true
                if hie['reversedFilter']:
                    # фильтруем по prod_short_name not_in filteredNames
                    base_query = base_query.where(
                        sa.literal_column(f"splitByString('|-|', src.prod_name)[-1]", sa.String).not_in(hie['filteredNames'])
                    )
                else:
                    # если reversedFilter = false, то фильтруем по prod_short_name in filteredNames
                    base_query = base_query.where(
                        sa.literal_column(f"splitByString('|-|', src.prod_name)[-1]", sa.String).in_(hie['filteredNames'])
                    )

                base_query = base_query.group_by(
                    tc.c.prod_tag,
                    tc.c.prod_parent_tag
                )

                ctes[f'level_reversed_{current_level}'] = base_query.cte(f'level_reversed_{current_level}')

            # для уровней выше
            else:
                pcte = ctes[f'level_reversed_{current_level + 1}']

                base_query = sa.select([
                    tc.c.prod_tag,
                    tc.c.prod_parent_tag,
                    sa.literal(current_level).label('hier_level'),
                ]).select_from(
                    tc.join(pcte, tc.c.prod_tag == pcte.c.prod_parent_tag)
                ).where(
                    tc.c.hier_num == selected_options['prod_hier_level'],
                    tc.c.prod_level == current_level
                )

                # если reversedFilter = true
                if hie['filteredNames']:
                    if hie['reversedFilter']:
                        # фильтруем по prod_short_name not_in filteredNames
                        base_query = base_query.where(
                            sa.literal_column(f"splitByString('|-|', src.prod_name)[-1]", sa.String).not_in(hie['filteredNames'])
                        )
                    else:
                        # если reversedFilter = false, то фильтруем по prod_short_name in filteredNames
                        base_query = base_query.where(
                            sa.literal_column(f"splitByString('|-|', src.prod_name)[-1]", sa.String).in_(hie['filteredNames'])
                        )

                base_query = base_query.group_by(
                    tc.c.prod_tag,
                    tc.c.prod_parent_tag
                )

                ctes[f'level_reversed_{current_level}'] = base_query.cte(f'level_reversed_{current_level}')

        logger.info(f"ctes: {ctes}")
        logger.info(f"--------------------------------")

        # union all всех level_ cte
        level_parts = []
        for level in range(1, level_max + 1):
            if f'level_reversed_{level}' in ctes:
                level_cte = ctes[f'level_reversed_{level}']
                level_parts.append(sa.select([
                    level_cte.c.prod_tag,
                    level_cte.c.hier_level
                ]))

        # union all всех level_ cte
        if parts:
            union_cte = sa.union_all(*parts).cte('union')
        else:
            union_cte = sa.select([tc.c.prod_tag]).where(False).cte('union')

        reversed_union_cte = sa.union_all(*level_parts).cte('union_reversed')

        final_query = sa.select([
            union_cte.c.prod_tag,
            union_cte.c.hier_level
        ]).select_from(
            union_cte.outerjoin(
                reversed_union_cte,
                and_(
                    union_cte.c.prod_tag == reversed_union_cte.c.prod_tag,
                    union_cte.c.hier_level == reversed_union_cte.c.hier_level
                )
            )
        ).where(
            or_(
                # Оставим только те prod_tag, которые встречаются в обоих union_cte и reversed_union_cte
                reversed_union_cte.c.hier_level > 0,
                # Сохраним hier_level для union_cte, которые не встречаются в reversed_union_cte
                union_cte.c.hier_level > level_max
            )
        )

        logger.info(f"final_query: {final_query}")
        logger.info(f"--------------------------------")

        return final_query

    # @staticmethod
    # def _generate_product_filters_cte_tags_bottom_up(
    #         mode: str,
    #         selected_options: dict[str, Any],
    #         rls_column: str,
    #         filters: dict[str, Any],
    #         prod_hier_level: int
    # ) -> sa.sql.selectable.CompoundSelect:
    #     """
    #     Copy of _generate_product_filters_cte_tags with little changes for  get product filters
    #     :param mode: basic/advanced
    #     :param selected_options: dict for filters hierarchy product
    #     :param rls_column: order_id?
    #     :param filters: list of filters
    #     :return: union all statement
    #     """

    #     from superset.connectors.sqla.models import SqlaTable
    #     from superset.utils.core import get_dataset_by_name

    #     dataset_id = get_dataset_by_name(SELECTOR_DATASOURCES.get("Product"))

    #     prod_ds: SqlaTable = db.session.query(SqlaTable).get(dataset_id)
    #     prod_ds.raise_for_access()

    #     tc: CTE
    #     # создаем CTE из датасета product2
    #     if prod_ds.is_virtual:
    #         tc = text(prod_ds.sql + "\n").columns(
    #             column("order_id", sa.Integer),
    #             column("prod_tag", sa.String),
    #             column("prod_name", sa.String),
    #             column("prod_parent_tag", sa.String),
    #             column("hier_num", sa.Integer),
    #             column("prod_level", sa.Integer),
    #             column("prod_level_name", sa.String)
    #         ).cte("src")
    #     else:
    #         cols = [
    #             prod_ds.c.order_id,
    #             prod_ds.c.prod_tag,
    #             prod_ds.c.prod_name,
    #             prod_ds.c.prod_parent_tag,
    #             prod_ds.c.hier_num,
    #             prod_ds.c.prod_level,
    #             prod_ds.c.prod_level_name,
    #         ]
    #         tc = sa.select(* cols).cte(name="src")
    #     ctes: dict[str, sa.sql.selectable.CTE] = {}

    #     # делаем проход снизу-вверх на готовых ctes
    #     # убираем ненужные уровни из selected_options['hierarchy']
    #     hierarchy = selected_options['hierarchy']

    #     while hierarchy and len(hierarchy[-1]['filteredNames']) == 0:
    #         hierarchy.pop()
    #     # определяем уровень, с которого начинаем итерироваться
    #     level_max: int = len(hierarchy)

    #     # если уровней нет или фильтры только на самом верхнем уровне
    #     if level_max == 0 or level_max == 1:
    #         return None

    #     for level_idx, hie in enumerate(reversed(hierarchy)):
    #         current_level = level_max - level_idx

    #         # для последнего уровня
    #         if level_idx == 0:
    #             base_query = sa.select([
    #                 tc.c.prod_tag,
    #                 tc.c.prod_parent_tag,
    #                 sa.literal_column(f"'{current_level}'").label('level')
    #             ]).where(
    #                 tc.c.order_id == filters['order_id'],
    #                 tc.c.hier_num == prod_hier_level,
    #                 tc.c.prod_level == current_level
    #             )

    #             # если reversedFilter = true
    #             if hie['reversedFilter']:
    #                 # фильтруем по prod_short_name not_in filteredNames
    #                 base_query = base_query.where(
    #                     tc.c.prod_short_name.not_in(hie['filteredNames'])
    #                 )
    #             else:
    #                 # если reversedFilter = false, то фильтруем по prod_short_name in filteredNames
    #                 base_query = base_query.where(
    #                     tc.c.prod_short_name.in_(hie['filteredNames'])
    #                 )

    #             base_query = base_query.group_by(
    #                 tc.c.prod_tag,
    #                 tc.c.prod_parent_tag
    #             )

    #             ctes[f'level_{current_level}'] = base_query.cte(f'level_{current_level}')

    #         # для уровней выше
    #         else:
    #             pcte = ctes[f'level_{current_level + 1}']

    #             base_query = sa.select([
    #                 tc.c.prod_tag,
    #                 tc.c.prod_parent_tag,
    #                 sa.literal_column(f"'{current_level}'").label('level')
    #             ]).select_from(
    #                 tc.join(pcte, tc.c.prod_tag == pcte.c.prod_parent_tag)
    #             ).where(
    #                 tc.c.hier_num == prod_hier_level,
    #                 tc.c.prod_level == current_level
    #             )

    #             # если reversedFilter = true
    #             if hie['filteredNames']:
    #                 if hie['reversedFilter']:
    #                     # фильтруем по prod_short_name not_in filteredNames
    #                     base_query = base_query.where(
    #                         tc.c.prod_short_name.not_in(hie['filteredNames'])
    #                     )
    #                 else:
    #                     # если reversedFilter = false, то фильтруем по prod_tag in filteredNames
    #                     base_query = base_query.where(
    #                         tc.c.prod_short_name.in_(hie['filteredNames'])
    #                     )

    #             base_query = base_query.group_by(
    #                 tc.c.prod_tag,
    #                 tc.c.prod_parent_tag
    #             )

    #             ctes[f'level_{current_level}'] = base_query.cte(f'level_{current_level}')

    #     # union all всех level_ cte
    #     level_parts = []
    #     for level in range(1, level_max + 1):
    #         if f'level_{level}' in ctes:
    #             level_cte = ctes[f'level_{level}']
    #             level_parts.append(sa.select([
    #                 level_cte.c.prod_tag,
    #                 level_cte.c.prod_parent_tag,
    #                 level_cte.c.level
    #             ]))

    #     union_query = sa.union_all(*level_parts).cte('union')

    #     final_query = sa.select([
    #         union_query.c.prod_tag,
    #         union_query.c.prod_parent_tag,
    #         union_query.c.level
    #     ])

    #     return final_query

    def get_product_filters_debug(
        self,
        prod_hier_level: int,
        rls_restriction: dict = None,
        start_product_tag: str = None,
        hierarchy: list[dict] = None
    ) -> dict[str, list]:
        """
        Get product filters from the database.

        :param prod_hier_level: prod_hier_level id (hier_num in database)
        :param rls_restriction: Dictionary containing rls_restriction.
        :param start_product_tag: start product tag
        :param hierarchy: hierarchy of filters
        :return: List of dicts with available product filters.
        """

        # all levels must be selected
        for hier in hierarchy:
            hier['selected'] = True

        # filters
        filters = {}
        if rls_restriction and isinstance(rls_restriction, dict):
            rls_column = rls_restriction.get("column")
            rls_value = rls_restriction.get("value")
            if rls_column and rls_value:
                filters[rls_column] = rls_value
        else:
            rls_column = ''

        tp = self.get_template_processor()
        tbl, cte = self.get_from_clause(tp)

        # define columns for select
        base_columns = [column(col) for col in PRODUCT_SELECTOR_COLUMNS]

        # select products from target hierarchy
        hier_num_column = column(HIER_NUM_COLUMN.lower())
        base_query = (
            sa.select(*base_columns)
            .select_from(tbl)
            .where(hier_num_column == prod_hier_level)
        )

        # apply filters
        for col, val in filters.items():
            colname = column(col)
            if isinstance(val, (list, tuple, set)):
                base_query = base_query.where(colname.in_(val))
            else:
                base_query = base_query.where(colname == val)

        # Create explicit subquery from base_query
        base_subquery = base_query.subquery('base_subquery')
        empty_parent_tag = ""
        mode = 'advanced'

        selected_options = {"start_product_tag": start_product_tag,
                            "hierarchy": hierarchy,
                            "prod_hier_level": prod_hier_level}

        # Define flag to skip inner join for empty filters
        skip_inner_join = (
            len(hierarchy) > 0 and
            all(
                hier['reversedFilter'] and len(hier['filteredNames']) == 0
                for hier in hierarchy
            )
        )

        if not skip_inner_join:
            product_tags_query = self._generate_product_filters_cte_tags(
                mode=mode,
                selected_options=selected_options,
                rls_column=rls_column,
                filters=filters
            )

            with self.database.get_sqla_engine_with_context() as engine:
                compile_opts = {'literal_binds': True}
                # logger.info(f"product_tags_query: {product_tags_query.compile(engine, compile_kwargs=compile_opts)}")
                # logger.info(f"--------------------------------")

            # Use product_tags_query to filter the available products
            product_tags_subquery = product_tags_query.subquery('product_tags')
            # Get all filters (first case)
            final_query = (
                sa.select(
                    base_subquery.c.prod_level_name.label("category"),
                    sa.func.array_agg(sa.func.distinct(base_subquery.c.prod_name)).label("available_products")
                )
                .join(
                    product_tags_subquery,
                    base_subquery.c.prod_tag == product_tags_subquery.c.prod_tag
                )
                .where(base_subquery.c.prod_parent_tag != empty_parent_tag)
                .group_by(base_subquery.c.prod_level_name)
                .order_by(base_subquery.c.prod_level_name)
            )
        else:
            final_query = (
                sa.select(
                    base_subquery.c.prod_level_name.label("category"),
                    sa.func.array_agg(sa.func.distinct(base_subquery.c.prod_name)).label("available_products")
                )
                .where(base_subquery.c.prod_parent_tag != empty_parent_tag)
                .group_by(base_subquery.c.prod_level_name)
                .order_by(base_subquery.c.prod_level_name)
            )

        # final query returns: prod_level_name,
        with self.database.get_sqla_engine_with_context() as engine:
            sql = final_query.compile(engine, compile_kwargs={'literal_binds': True})
            formatted_sql = sqlparse.format(str(sql), reindent=True)

        return formatted_sql

    def values_for_column(
        self,
        column_name: str,
        limit: int = 10000,
        denormalize_column: bool = False,
    ) -> list[Any]:
        # denormalize column name before querying for values
        # unless disabled in the dataset configuration
        db_dialect = self.database.get_dialect()
        column_name_ = (
            self.database.db_engine_spec.denormalize_name(db_dialect, column_name)
            if denormalize_column
            else column_name
        )
        cols = {col.column_name: col for col in self.columns}
        target_col = cols[column_name_]
        tp = self.get_template_processor()
        tbl, cte = self.get_from_clause(tp)

        qry = (
            sa.select(
                # The alias (label) here is important because some dialects will
                # automatically add a random alias to the projection because of the
                # call to DISTINCT; others will uppercase the column names. This
                # gives us a deterministic column name in the dataframe.
                [target_col.get_sqla_col(template_processor=tp).label("column_values")]
            )
            .select_from(tbl)
            .distinct()
        )
        if limit:
            qry = qry.limit(limit)

        if self.fetch_values_predicate:
            qry = qry.where(self.get_fetch_values_predicate(template_processor=tp))

        with self.database.get_sqla_engine_with_context() as engine:
            sql = str(qry.compile(engine, compile_kwargs={"literal_binds": True}))
            sql = self._apply_cte(sql, cte)
            sql = self.mutate_query_from_config(sql)

            # pylint: disable=protected-access
            if engine.dialect.identifier_preparer._double_percents:
                sql = sql.replace("%%", "%")

            df = pd.read_sql_query(sql=sql, con=engine)
            # replace NaN with None to ensure it can be serialized to JSON
            df = df.replace({np.nan: None})
            return df["column_values"].to_list()

    def get_timestamp_expression(
        self,
        column: dict[str, Any],
        time_grain: Optional[str],
        label: Optional[str] = None,
        template_processor: Optional[BaseTemplateProcessor] = None,
    ) -> Union[TimestampExpression, Label]:
        """
        Return a SQLAlchemy Core element representation of self to be used in a query.

        :param column: column object
        :param time_grain: Optional time grain, e.g. P1Y
        :param label: alias/label that column is expected to have
        :param template_processor: template processor
        :return: A TimeExpression object wrapped in a Label if supported by db
        """
        label = label or utils.DTTM_ALIAS
        column_spec = self.db_engine_spec.get_column_spec(column.get("type"))
        type_ = column_spec.sqla_type if column_spec else sa.DateTime
        col = sa.column(column.get("column_name"), type_=type_)

        if template_processor:
            expression = template_processor.process_template(column["column_name"])
            col = sa.literal_column(expression, type_=type_)

        time_expr = self.db_engine_spec.get_timestamp_expr(col, None, time_grain)
        return self.make_sqla_column_compatible(time_expr, label)

    def convert_tbl_column_to_sqla_col(
        self,
        tbl_column: "TableColumn",
        label: Optional[str] = None,
        template_processor: Optional[BaseTemplateProcessor] = None,
    ) -> Column:
        label = label or tbl_column.column_name
        db_engine_spec = self.db_engine_spec
        column_spec = db_engine_spec.get_column_spec(self.type, db_extra=self.db_extra)
        type_ = column_spec.sqla_type if column_spec else None
        if expression := tbl_column.expression:
            if template_processor:
                expression = template_processor.process_template(expression)
            col = literal_column(expression, type_=type_)
        else:
            col = sa.column(tbl_column.column_name, type_=type_)
        col = self.make_sqla_column_compatible(col, label)
        return col


    def get_comparison_periods_year_analogous(
        self,
        selected_periods,
        period_column_name: str,
        selector_filters: Optional[list[dict]] = None,
        column_to_return: Optional[str] = None,
        period_df: pd.DataFrame = None,
    ) -> list[str]:
        """
        Получает периоды для аналогичного периода прошлого года, если они есть в датасете.

        :param selected_periods: Список выбранных периодов (например, ['M 2024 08', 'M 2024 09']).
        :param period_column_name: Название столбца с периодами в датасете.
        :param selector_filters: Список фильтров для применения к данным.
        :param column_to_return: название колонки которую нужно вернуть вместо period_column_name
        :return: Список периодов за прошлый год, которые есть в датасете.
        """

        if not selected_periods:
            return []

        comparison_dates = []

        for period in selected_periods:
            parts = period.split()
            date_identifier = parts[0]  # 'W' or 'M'
            year = int(parts[1])
            date_number = parts[2]

            previous_year = year - 1
            comparison_dates.append(f"{date_identifier} {previous_year} {date_number}")

        columns = [period_column_name]
        sql_filters = None

        if column_to_return:
            columns.append(column_to_return.upper())

        if selector_filters:
            rls_column = selector_filters[0]["col"]
            rls_value = selector_filters[0]["val"]
            sql_filters = {rls_column: rls_value}

        if period_df is not None:
            df = period_df
        else:
            # Загружаем данные с сортировкой в SQL по периоду
            df = self._fetch_from_physical_table(
                table_name=PERIOD_ORDER_TABLE_NAME,
                column_names=columns,
                order_by=period_column_name,
                order_ascending=True,
                filters=sql_filters,
            )

        if df is None or df.empty:
            raise ValueError(f"No data returned for columns: {period_column_name}")

        available_dates = set(df[period_column_name])
        valid_comparison_dates = [date for date in comparison_dates if date in available_dates]

        if len(valid_comparison_dates) == 0:
            raise ValueError(f"No analogous period dates for {selected_periods} in a dataset")

        df["parsed_date"] = df[period_column_name].apply(self.parse_timestamp)

        filtered_df = df[
            df[period_column_name].isin(valid_comparison_dates)
        ]

        # Данные уже отсортированы в SQL, дополнительная сортировка не нужна
        if column_to_return:
            return filtered_df[[period_column_name, column_to_return]]
        else:
            return filtered_df[period_column_name].to_list()


    def get_comparison_periods_previous(
        self,
        selected_periods,
        period_column_name: str,
        selector_filters: Optional[list[dict]] = None,
        column_to_return: Optional[str] = None,
        group_by_period: bool = False,
        period_df: pd.DataFrame = None,
    ):
        """
        Получает предыдущий аналогичный период относительно переданных дат.

        :param selected_periods: список периодов вида ['M 2024 08', 'M 2024 09']
        :param period_column_name: название колонки с периодами в датасете
        :param selector_filters: Список фильтров для применения к данным.
        :param column_to_return: название колонки которую нужно вернуть вместо period_column_name
        :param group_by_period: флаг группировки по периодам. Если False и периодов несколько,
                                для каждого периода вычисляется индивидуальный предыдущий период
        :return: список доступных периодов за предыдущий аналогичный интервал
        """

        if not selected_periods:
            return []

        granularity = selected_periods[0][0]

        columns = [period_column_name]
        sql_filters = None

        if column_to_return:
            columns.append(column_to_return)

        if selector_filters:
            rls_column = selector_filters[0]["col"]
            rls_value = selector_filters[0]["val"]
            sql_filters = {rls_column: rls_value}

        if period_df is not None:
            df = period_df
        else:
            # Загружаем данные с сортировкой в SQL по периоду
            df = self._fetch_from_physical_table(
                table_name=PERIOD_ORDER_TABLE_NAME,
                column_names=columns,
                order_by=period_column_name,
                order_ascending=True,
                filters=sql_filters,
            )

        if df is None or df.empty:
            raise ValueError(f"No data returned for columns: {period_column_name}")

        df["parsed_date"] = df[period_column_name].apply(self.parse_timestamp)

        # Если group_by_period = False, вычисляем индивидуальный предыдущий период для каждого выбранного периода
        # Это работает для месяцев (M), недель (W) и других типов периодов
        if not group_by_period:
            prev_periods_list: list[str] = []
            prev_periods_df_list: list[pd.DataFrame] = []
            
            # Получаем уникальные периоды (данные уже отсортированы в SQL)
            all_periods_df = df.drop_duplicates(subset=period_column_name)
            period_to_idx = {
                period_value: idx
                for idx, period_value in enumerate(all_periods_df[period_column_name].tolist())
            }
            all_periods_list = all_periods_df[period_column_name].tolist()
            
            for period in selected_periods:
                current_idx = period_to_idx.get(period)
                if current_idx is None or current_idx == 0:
                    continue
                prev_idx = current_idx - 1
                previous_period = all_periods_list[prev_idx]
                prev_periods_list.append(previous_period)
                
                if column_to_return:
                    prev_periods_df_list.append(all_periods_df.iloc[[prev_idx]])
            
            if column_to_return:
                if prev_periods_df_list:
                    prev_periods_df = pd.concat(prev_periods_df_list, ignore_index=True)
                    # Данные уже отсортированы в SQL, дополнительная сортировка не нужна
                    return prev_periods_df[[period_column_name, column_to_return]]
                return pd.DataFrame(columns=[period_column_name, column_to_return])
            
            return prev_periods_list

        # Старая логика для group_by_period = True (вычисляет диапазон предыдущих периодов)
        selected_dates = [self.parse_timestamp(p) for p in set(selected_periods)]

        if len(selected_dates) == 1:
            if granularity in ['M', 'R']:
                start_prev_period = selected_dates[0] - pd.DateOffset(months=1)
                end_prev_period = start_prev_period
            elif granularity == 'W':
                start_prev_period = None
                end_prev_period = None
            else:
                raise ValueError(f"Unknown granularity: {granularity}")

        else:
            min_selected_date = min(selected_dates)
            max_selected_date = max(selected_dates)
            time_delta = max_selected_date - min_selected_date

            if granularity in ['M', 'R']:
                start_prev_period = min_selected_date - pd.DateOffset(months=(time_delta.days // 30 + 1))
                end_prev_period = max_selected_date - pd.DateOffset(months=(time_delta.days // 30 + 1))
            elif granularity == 'W':
                start_prev_period = min_selected_date - pd.Timedelta(weeks=time_delta.days // 7 + 1)
                end_prev_period = max_selected_date - pd.Timedelta(weeks=time_delta.days // 7 + 1)
            else:
                raise ValueError(f"Unknown granularity: {granularity}")

        # обрабатываем выбор одного недельного периода
        if len(selected_periods) == 1 and granularity == 'W':
            # Данные уже отсортированы в SQL
            prev_periods_df = df.drop_duplicates(subset=period_column_name)
            # находим индекс выбранного периода
            periods_list = prev_periods_df[period_column_name].tolist()
            current_idx = periods_list.index(selected_periods[0])

            # если текущая дата не самая ранняя
            if current_idx > 0:
                # отфильтруем датафрейм, оставим только более ранние периоды
                previous_period = periods_list[current_idx - 1]
                prev_periods_df = prev_periods_df[prev_periods_df[period_column_name] == previous_period]
            else:
                # пустой датафрейм с нашим набором колонок для единства обработки
                prev_periods_df = pd.DataFrame(columns=df.columns)
        else:
            prev_periods_df = df[
                (df["parsed_date"] >= start_prev_period) &
                (df["parsed_date"] <= end_prev_period)
            ]

        # Данные уже отсортированы в SQL, дополнительная сортировка не нужна
        if column_to_return:
            return prev_periods_df[[period_column_name, column_to_return]]
        else:
            return prev_periods_df[period_column_name].tolist()


    def get_periods_by_selected_value(
        self,
        selected_period: str,
        period_column_name: str,
        selector_filters: Optional[list[dict]] = None,
        column_to_return: Optional[str] = None,
        period_df: pd.DataFrame = None,
    ) -> list:
        """
        Returns periods based on predefined period selections.

        :param selected_period: Key from PERIOD_MAPPING_SELECTOR (e.g. 'last_4_weeks')
        :param period_column_name: Column with period identifiers
        :param selector_filters: List of filters to apply to the data
        :param column_to_return: Column name to return instead of period_column_name
        :return: List of periods matching the selected criteria
        """

        period_params = PERIOD_MAPPING_SELECTOR.get(selected_period, {})
        period_type = period_params.get("period_type")
        period_count = period_params.get("period_count")

        columns = [period_column_name]
        sql_filters = None

        if column_to_return:
            columns.append(column_to_return.upper())

        if selector_filters:
            rls_column = selector_filters[0]["col"]
            rls_value = selector_filters[0]["val"]
            sql_filters = {rls_column: rls_value}

        if period_df is not None:
            df = period_df
        else:
            # Загружаем данные с сортировкой в SQL по периоду
            df = self._fetch_from_physical_table(
                table_name=PERIOD_ORDER_TABLE_NAME,
                column_names=columns,
                order_by=period_column_name,
                order_ascending=True,
                filters=sql_filters,
            )

        df["parsed_date"] = df[period_column_name].apply(self.parse_timestamp)

        filtered_sorted_df = self.filter_period(df, period_type, period_count, period_column_name)

        if column_to_return:
            return filtered_sorted_df[[period_column_name, column_to_return]]
        else:
            return filtered_sorted_df[period_column_name].to_list()


    def get_custom_periods_by_selected_value(
        self,
        selected_period: str,
        period_column_name: str,
        selector_filters: Optional[list[dict]] = None,
        column_to_return: Optional[str] = None,
        period_df: pd.DataFrame = None,
    ) -> list:
        """
        Returns periods within specified date range.

        :param selected_period: Period range (e.g. 'M 2024 01:M 2024 12')
        :param period_column_name: Column with period identifiers
        :param selector_filters: List of filters to apply to the data
        :param column_to_return: Column name to return instead of period_column_name
        :return: List of periods within selected range
        """
        min_per_name, max_per_name = self.parse_period_name(selected_period)

        columns = [period_column_name]
        sql_filters = None

        if column_to_return:
            columns.append(column_to_return.upper())

        if selector_filters:
            rls_column = selector_filters[0]["col"]
            rls_value = selector_filters[0]["val"]
            sql_filters = {rls_column: rls_value}

        if period_df is not None:
            df = period_df
        else:
            # Загружаем данные с сортировкой в SQL по периоду
            df = self._fetch_from_physical_table(
                table_name=PERIOD_ORDER_TABLE_NAME,
                column_names=columns,
                order_by=period_column_name,
                order_ascending=True,
                filters=sql_filters,
            )

        df["parsed_date"] = df[period_column_name].apply(self.parse_timestamp)

        min_date, max_date = self.parse_timestamp(min_per_name), self.parse_timestamp(max_per_name)

        filtered_df = df[(df["parsed_date"] >= min_date) & (df["parsed_date"] <= max_date)]

        # Данные уже отсортированы в SQL, дополнительная сортировка не нужна
        if column_to_return:
            return filtered_df[[period_column_name, column_to_return]]
        else:
            return filtered_df[period_column_name].to_list()


    def parse_timestamp(
        self,
        timestamp
    ) -> pd.Timestamp:
        """Parses a timestamp string into a pandas Timestamp object."""
        if timestamp is None:
            raise ValueError(f"None timestamp received: '{timestamp}', type: {type(timestamp)}")

        if not timestamp:
            raise ValueError(f"Invalid timestamp received: {timestamp}")

        granularity = timestamp[0]

        year = int(timestamp[2:6])
        value = int(timestamp[7:])

        if granularity == 'W':
            return pd.to_datetime(f'{year}-W{value}-1', format='%G-W%V-%u')
        elif granularity in {'M', 'R'}:
            return pd.Timestamp(year=year, month=value, day=1)
        else:
            raise ValueError(f"Unknown granularity: {granularity}")


    def parse_period_name(self, selected_value: str) -> tuple[str, str]:
        """
        Converts human-readable period names to standardized format.

        :param selected_value: Period range string in format 'M 2024 01:M 2024 12' or 'W 2024 01:W 2024 52'
        :return: Tuple of formatted start and end periods in a per_name column format
        """
        try:
            # Split the input into start and end periods
            min_per_name, max_per_name = selected_value.split(':')
            return min_per_name, max_per_name
        except ValueError:
            raise ValueError(f"Invalid period format: '{selected_value}'. Expected format: 'M 2024 01:M 2024 12'")


    def filter_period(
        self,
        df: pd.DataFrame,
        period_type: str,
        period_count: int,
        period_column_name: str = None
    ) -> pd.DataFrame:
        """
        Filters the DataFrame based on the given period type and count.

        :param df: Input DataFrame
        :param period_type: Type of period ('week', 'month', 'YTD')
        :param period_count: Number of periods to filter
        :param period_column_name: Name of the column containing period values (optional, auto-detected if not provided)
        :return: Filtered DataFrame
        """
        last_date = df["parsed_date"].max()

        if period_type == 'week':
            threshold = last_date - pd.Timedelta(weeks=period_count)
        elif period_type == 'month':
            threshold = last_date - pd.DateOffset(months=period_count)
        elif period_type == 'YTD':
            # Определяем имя колонки с периодами, если не передано
            actual_period_column = period_column_name
            if actual_period_column is None:
                # Ищем колонку, которая не является 'parsed_date'
                period_columns = [col for col in df.columns if col != 'parsed_date']
                if period_columns:
                    actual_period_column = period_columns[0]
                else:
                    # Fallback: используем 1 января
                    start_of_year = pd.Timestamp(year=last_date.year, month=1, day=1)
                    return df[
                        (df["parsed_date"] >= start_of_year) &
                        (df["parsed_date"] <= last_date)
                    ]
            
            # Определяем гранулярность по первому символу периода
            # Если период начинается с 'W' - это недели, иначе месяцы
            first_period = df[actual_period_column].iloc[0] if not df.empty else None
            is_week_granularity = first_period and str(first_period).startswith('W')
            
            if is_week_granularity:
                # Для недель находим первую неделю года из доступных периодов
                year = last_date.year
                # Фильтруем периоды текущего года
                year_periods = df[df[actual_period_column].str.startswith(f'W {year}')]
                
                if not year_periods.empty:
                    # Находим период с минимальным номером недели
                    # Формат: "W YYYY NN", где NN - номер недели
                    first_week_period = year_periods[actual_period_column].min()
                    try:
                        # Парсим дату первой недели года
                        start_of_year = self.parse_timestamp(first_week_period)
                    except (ValueError, IndexError, AttributeError):
                        # Если не удалось распарсить, используем 1 января как fallback
                        start_of_year = pd.Timestamp(year=year, month=1, day=1)
                else:
                    # Если нет периодов текущего года, используем 1 января
                    start_of_year = pd.Timestamp(year=year, month=1, day=1)
            else:
                # Для месяцев используем 1 января как обычно
                start_of_year = pd.Timestamp(year=last_date.year, month=1, day=1)
            
            # Данные уже отсортированы в SQL, дополнительная сортировка не нужна
            return df[
                (df["parsed_date"] >= start_of_year) &
                (df["parsed_date"] <= last_date)
            ]
        else:
            raise ValueError(f"Invalid period type: '{period_type}', {df.head()}. Use 'week', 'month', or 'YTD'.")

        # Данные уже отсортированы в SQL, дополнительная сортировка не нужна
        return df[
            (df["parsed_date"] > threshold)
        ]


    def get_period_values(
            self,
            selector: utils.Selector,
            period_column_name: str,
            from_table: TableClause
    ) -> list[str]:
        """
        Processes the `selector` parameters and adds the appropriate conditions to the SQL query.

        :param selector: dict with selector configuration.
        :param period_column_name: Name of the column in the table.
        :param from_table: Table object for SQL query.
        :return: List of unique filtered period values.
        """

        selected_value = selector.get("selected_period")
        options = selector.get("avaliable_periods", [])
        period_selector_type = selector.get("period_selector_type")

        # Validate selected value
        if not any(option["value"] == selected_value and option["available"] for option in options):
            logger.info(f"Invalid selection in '{selector['label_selector']}': '{selected_value}' is not available.")

        period_params = PERIOD_MAPPING_SELECTOR.get(selected_value, {})

        # Extract filter parameters
        if period_selector_type == 'Custom':
            period_type = period_selector_type
        else:
            period_type = period_params.get("period_type")

        # Generate SQL query with ORDER BY and fetch data
        selector_query = (
            sa.select(Column(period_column_name))
            .select_from(from_table)
            .order_by(Column(period_column_name).asc())
        )
        compiled_query = self.database.compile_sqla_query(selector_query)

        df = self.database.get_df(compiled_query)

        # Parse and filter data
        if df is None or df.empty:
            raise ValueError(f"No data returned for dataset with Period selector. Empty query result: {compiled_query}")

        if period_column_name not in df.columns:
            raise ValueError(f"Column '{period_column_name}' not found in DataFrame")

        df["parsed_date"] = df[period_column_name].apply(self.parse_timestamp)

        # Обработка кастомных периодов
        if period_type == 'Custom':
            try:
                min_per_name, max_per_name = self.parse_period_name(selected_value)
                min_date = self.parse_timestamp(min_per_name)
                max_date = self.parse_timestamp(max_per_name)

                # Данные уже отсортированы в SQL, дополнительная сортировка не нужна
                filtered_df = df[
                    (df["parsed_date"] >= min_date) &
                    (df["parsed_date"] <= max_date)
                ]
            except Exception as e:
                raise ValueError(f"Error processing custom period '{selected_value}': {str(e)}")
        else: # обработка не кастомных периодов
            period_count = period_params.get("period_count")
            filtered_df = self.filter_period(df, period_type, period_count, period_column_name)

        # Return unique period values
        unique_values = filtered_df[period_column_name].unique().tolist()

        return unique_values


    def get_fact_from_datasource(
            self,
            datasource_id: int,
            datasource_type: str,
            row_id: int,
            column: str
    ):
        from superset.daos.datasource import DatasourceDAO
        from superset.daos.exceptions import DatasourceNotFound, DatasourceTypeNotSupportedError
        try:
            datasource = DatasourceDAO.get_datasource(
                DatasourceType(datasource_type), datasource_id
            )
            datasource.raise_for_access()
        except ValueError:
            raise ValueError(f"Invalid datasource type: {datasource_type}")
        except DatasourceTypeNotSupportedError as ex:
            raise DatasourceTypeNotSupportedError(ex.message)
        except DatasourceNotFound as ex:
            raise DatasourceNotFound(ex.message)
        except SupersetSecurityException as ex:
            raise SupersetSecurityException(ex.message)

        denormalize_columns = not datasource.normalize_columns
        columns_to_extract = [
                    ID_COLUMN,
                    TARGET_COLUMN_FOR_RULE,
                    SQL_RULE_COLUMN,
                    column
                    ]

        def get_fact_df(
                datasource: DatasourceDAO,
                columns_to_extract: list[str],
                denormalize_columns: bool = False,
        ):
            columns_upper = [col.upper() for col in columns_to_extract]
            db_dialect = datasource.database.get_dialect()

            # Denormalize column names if required
            column_names_ = [
                datasource.database.db_engine_spec.denormalize_name(db_dialect, col)
                if denormalize_columns else col
                for col in columns_upper
            ]

            # Build a map of available columns (uppercase for consistency)
            cols = {col.column_name.upper(): col for col in datasource.columns}

            # Validate and retrieve the target columns
            target_cols = [cols[col_name] for col_name in column_names_ if col_name in cols]
            if len(target_cols) != len(columns_upper):
                missing = set(columns_upper) - set(cols.keys())
                raise ValueError(f"Columns not found in dataset: {missing}")

            tp = datasource.get_template_processor()
            tbl, cte = datasource.get_from_clause(tp)

            # Build the SQLAlchemy query
            qry = (
                sa.select([
                    target_col.get_sqla_col(template_processor=tp).label(col_name)
                    for target_col, col_name in zip(target_cols, columns_to_extract)
                ])
                .select_from(tbl)
            )

            if datasource.fetch_values_predicate:
                qry = qry.where(datasource.get_fetch_values_predicate(template_processor=tp))

            with datasource.database.get_sqla_engine_with_context() as engine:
                sql = str(qry.compile(engine, compile_kwargs={"literal_binds": True}))
                sql = datasource._apply_cte(sql, cte)
                sql = datasource.mutate_query_from_config(sql)

                # Handle dialect-specific SQL adjustments
                if engine.dialect.identifier_preparer._double_percents:
                    sql = sql.replace("%%", "%")

                # Execute the query and fetch the results
                df = pd.read_sql_query(sql=sql, con=engine)

                # Replace NaN with None to ensure JSON serializability
                df = df.replace({np.nan: None})

                return df

        def escape_columns_in_formula(formula):
            try:
                def replacer(match):
                    return match.group(1) + '\"' + match.group(2) + '\"' + match.group(3)
                pattern = r'(\b\w+\()([A-Za-z0-9_]+)(\))'
                return re.sub(pattern, replacer, formula)
            except:
                raise ValueError(f"Incorrect value in SQL RULE COLUMN for FACT selector")

        df_fact = get_fact_df(
            datasource=datasource,
            columns_to_extract=columns_to_extract,
            denormalize_columns=denormalize_columns
        )

        sql_expression_col = df_fact.loc[df_fact[ID_COLUMN] == row_id, SQL_RULE_COLUMN].iloc[0]
        sql_expression = escape_columns_in_formula(sql_expression_col)

        label = df_fact.loc[df_fact[ID_COLUMN] == row_id, column].iloc[0]

        return sql_expression, label


    def get_sqla_query(  # pylint: disable=too-many-arguments,too-many-locals,too-many-branches,too-many-statements
        self,
        apply_fetch_values_predicate: bool = False,
        columns: Optional[list[Column]] = None,
        extras: Optional[dict[str, Any]] = None,
        filter: Optional[  # pylint: disable=redefined-builtin
            list[utils.QueryObjectFilterClause]
        ] = None,
        selectors: Optional[
            list[utils.Selector]
        ] = None,
        korus_export_info: Optional[utils.KorusExportInfo] = None,
        rls_restriction: Optional[list[dict]] = None,
        group_by_period: Optional[bool] = False,
        use_comparison_period_prev: Optional[bool] = False,
        fixed_period: dict[str, Any] = None,
        from_dttm: Optional[datetime] = None,
        granularity: Optional[str] = None,
        groupby: Optional[list[Column]] = None,
        inner_from_dttm: Optional[datetime] = None,
        inner_to_dttm: Optional[datetime] = None,
        is_rowcount: bool = False,
        is_timeseries: bool = True,
        metrics: Optional[list[Metric]] = None,
        orderby: Optional[list[OrderBy]] = None,
        order_desc: bool = True,
        to_dttm: Optional[datetime] = None,
        series_columns: Optional[list[Column]] = None,
        series_limit: Optional[int] = None,
        series_limit_metric: Optional[Metric] = None,
        row_limit: Optional[int] = None,
        row_offset: Optional[int] = None,
        timeseries_limit: Optional[int] = None,
        timeseries_limit_metric: Optional[Metric] = None,
        time_shift: Optional[str] = None,
    ) -> SqlaQuery:
        """Querying any sqla table from this common interface"""
        if granularity not in self.dttm_cols and granularity is not None:
            granularity = self.main_dttm_col

        extras = extras or {}
        time_grain = extras.get("time_grain_sqla")

        template_kwargs = {
            "columns": columns,
            "from_dttm": from_dttm.isoformat() if from_dttm else None,
            "groupby": groupby,
            "metrics": metrics,
            "row_limit": row_limit,
            "row_offset": row_offset,
            "time_column": granularity,
            "time_grain": time_grain,
            "to_dttm": to_dttm.isoformat() if to_dttm else None,
            "table_columns": [col.column_name for col in self.columns],
            "filter": filter,
        }
        columns = columns or []
        groupby = groupby or []
        rejected_adhoc_filters_columns: list[Union[str, ColumnTyping]] = []
        applied_adhoc_filters_columns: list[Union[str, ColumnTyping]] = []
        db_engine_spec = self.db_engine_spec
        series_column_labels = [
            db_engine_spec.make_label_compatible(column)
            for column in utils.get_column_names(
                columns=series_columns or [],
            )
        ]
        # deprecated, to be removed in 2.0
        if is_timeseries and timeseries_limit:
            series_limit = timeseries_limit
        series_limit_metric = series_limit_metric or timeseries_limit_metric
        template_kwargs.update(self.template_params_dict)
        extra_cache_keys: list[Any] = []
        template_kwargs["extra_cache_keys"] = extra_cache_keys
        removed_filters: list[str] = []
        applied_template_filters: list[str] = []
        template_kwargs["removed_filters"] = removed_filters
        template_kwargs["applied_filters"] = applied_template_filters
        template_processor = self.get_template_processor(**template_kwargs)
        prequeries: list[str] = []
        orderby = orderby or []
        need_groupby = bool(metrics is not None or groupby)
        metrics = metrics or []

        # For backward compatibility
        if granularity not in self.dttm_cols and granularity is not None:
            granularity = self.main_dttm_col

        columns_by_name: dict[str, "TableColumn"] = {
            col.column_name: col for col in self.columns
        }

        metrics_by_name: dict[str, "SqlMetric"] = {
            m.metric_name: m for m in self.metrics
        }

        if not granularity and is_timeseries:
            raise QueryObjectValidationError(
                _(
                    "Datetime column not provided as part table configuration "
                    "and is required by this type of chart"
                )
            )
        if not metrics and not columns and not groupby:
            raise QueryObjectValidationError(_("Empty query?"))

        for selector in selectors:
            if selector['type_selector'] == "Fact":
                selected_fact = selector.get("selected_fact", None)
                if not selected_fact or selected_fact == NO_SELECTOR:
                    continue
                sql_expression, label = self.get_fact_from_datasource(
                    datasource_id=selected_fact['datasource_id'],
                    datasource_type=selected_fact['datasource_type'],
                    row_id=selected_fact['row_id'],
                    column=selected_fact['column']
                )
                if metrics:
                    metrics = []
                    metrics.append(
                        AdhocMetric(
                            aggregate=None,
                            column=None,
                            expressionType="SQL",
                            hasCustomLabel=True,
                            label=label,
                            sqlExpression=sql_expression
                        )
                    )
                    orderby = []
                    orderby.append(
                        tuple(
                            [
                                AdhocMetric(
                                    aggregate=None,
                                    column=None,
                                    expressionType="SQL",
                                    hasCustomLabel=True,
                                    label=label,
                                    sqlExpression=sql_expression
                                ),
                                False
                            ]
                        )
                    )
                else:
                    raise ValueError(f"impossible to apply a fact selector, because the original chart has more or less one FACT")

        metrics_exprs: list[ColumnElement] = []
        for metric in metrics:
            if utils.is_adhoc_metric(metric):
                assert isinstance(metric, dict)
                metrics_exprs.append(
                    self.adhoc_metric_to_sqla(
                        metric=metric,
                        columns_by_name=columns_by_name,
                        template_processor=template_processor,
                    )
                )
            elif isinstance(metric, str) and metric in metrics_by_name:
                metrics_exprs.append(
                    metrics_by_name[metric].get_sqla_col(
                        template_processor=template_processor
                    )
                )
            else:
                raise QueryObjectValidationError(
                    _("Metric '%(metric)s' does not exist", metric=metric)
                )

        if metrics_exprs:
            main_metric_expr = metrics_exprs[0]
        else:
            main_metric_expr, label = literal_column("COUNT(*)"), "ccount"
            main_metric_expr = self.make_sqla_column_compatible(main_metric_expr, label)

        # To ensure correct handling of the ORDER BY labeling we need to reference the
        # metric instance if defined in the SELECT clause.
        # use the key of the ColumnClause for the expected label
        metrics_exprs_by_label = {m.key: m for m in metrics_exprs}
        metrics_exprs_by_expr = {str(m): m for m in metrics_exprs}

        # Since orderby may use adhoc metrics, too; we need to process them first
        orderby_exprs: list[ColumnElement] = []
        for orig_col, ascending in orderby:
            col: Union[AdhocMetric, ColumnElement] = orig_col
            if isinstance(col, dict):
                col = cast(AdhocMetric, col)
                if col.get("sqlExpression"):
                    col["sqlExpression"] = self._process_sql_expression(
                        expression=col["sqlExpression"],
                        database_id=self.database_id,
                        schema=self.schema,
                        template_processor=template_processor,
                    )
                if utils.is_adhoc_metric(col):
                    # add adhoc sort by column to columns_by_name if not exists
                    col = self.adhoc_metric_to_sqla(col, columns_by_name)
                    # if the adhoc metric has been defined before
                    # use the existing instance.
                    col = metrics_exprs_by_expr.get(str(col), col)
                    need_groupby = True
            elif col in columns_by_name:
                col = self.convert_tbl_column_to_sqla_col(
                    columns_by_name[col], template_processor=template_processor
                )
            elif col in metrics_exprs_by_label:
                col = metrics_exprs_by_label[col]
                need_groupby = True
            elif col in metrics_by_name:
                col = metrics_by_name[col].get_sqla_col(
                    template_processor=template_processor
                )
                need_groupby = True

            if isinstance(col, ColumnElement):
                orderby_exprs.append(col)
            else:
                # Could not convert a column reference to valid ColumnElement
                raise QueryObjectValidationError(
                    _("Unknown column used in orderby: %(col)s", col=orig_col)
                )

        select_exprs: list[Union[Column, Label]] = []
        groupby_all_columns = {}
        groupby_series_columns = {}

        # filter out the pseudo column  __timestamp from columns
        columns = [col for col in columns if col != utils.DTTM_ALIAS]
        dttm_col = columns_by_name.get(granularity) if granularity else None

        if need_groupby:
            # dedup columns while preserving order
            columns = groupby or columns
            for selected in columns:
                if isinstance(selected, str):
                    # if groupby field/expr equals granularity field/expr
                    if selected == granularity:
                        table_col = columns_by_name[selected]
                        outer = table_col.get_timestamp_expression(
                            time_grain=time_grain,
                            label=selected,
                            template_processor=template_processor,
                        )
                    # if groupby field equals a selected column
                    elif selected in columns_by_name:
                        outer = self.convert_tbl_column_to_sqla_col(
                            columns_by_name[selected],
                            template_processor=template_processor,
                        )
                    else:
                        selected = validate_adhoc_subquery(
                            selected,
                            self.database_id,
                            self.schema,
                        )
                        outer = literal_column(f"({selected})")
                        outer = self.make_sqla_column_compatible(outer, selected)
                else:
                    outer = self.adhoc_column_to_sqla(
                        col=selected, template_processor=template_processor
                    )
                groupby_all_columns[outer.name] = outer
                if (
                    is_timeseries and not series_column_labels
                ) or outer.name in series_column_labels:
                    groupby_series_columns[outer.name] = outer
                select_exprs.append(outer)
        elif columns:
            for selected in columns:
                if is_adhoc_column(selected):
                    _sql = selected["sqlExpression"]
                    _column_label = selected["label"]
                elif isinstance(selected, str):
                    _sql = selected
                    _column_label = selected

                selected = validate_adhoc_subquery(
                    _sql,
                    self.database_id,
                    self.schema,
                )

                select_exprs.append(
                    self.convert_tbl_column_to_sqla_col(
                        columns_by_name[selected], template_processor=template_processor
                    )
                    if isinstance(selected, str) and selected in columns_by_name
                    else self.make_sqla_column_compatible(
                        literal_column(selected), _column_label
                    )
                )
            metrics_exprs = []

        if granularity:
            if granularity not in columns_by_name or not dttm_col:
                raise QueryObjectValidationError(
                    _(
                        'Time column "%(col)s" does not exist in dataset',
                        col=granularity,
                    )
                )
            time_filters = []

            if is_timeseries:
                timestamp = dttm_col.get_timestamp_expression(
                    time_grain=time_grain, template_processor=template_processor
                )
                # always put timestamp as the first column
                select_exprs.insert(0, timestamp)
                groupby_all_columns[timestamp.name] = timestamp

            # Use main dttm column to support index with secondary dttm columns.
            if (
                self.always_filter_main_dttm
                and self.main_dttm_col in self.dttm_cols
                and self.main_dttm_col != dttm_col.column_name
            ):
                time_filters.append(
                    self.get_time_filter(
                        time_col=columns_by_name[self.main_dttm_col],
                        start_dttm=from_dttm,
                        end_dttm=to_dttm,
                        template_processor=template_processor,
                    )
                )

            time_filter_column = self.get_time_filter(
                time_col=dttm_col,
                start_dttm=from_dttm,
                end_dttm=to_dttm,
                template_processor=template_processor,
            )
            time_filters.append(time_filter_column)

        # Always remove duplicates by column name, as sometimes `metrics_exprs`
        # can have the same name as a groupby column (e.g. when users use
        # raw columns as custom SQL adhoc metric).
        select_exprs = remove_duplicates(
            select_exprs + metrics_exprs, key=lambda x: x.name
        )

        # Expected output columns
        labels_expected = [c.key for c in select_exprs]

        # Order by columns are "hidden" columns, some databases require them
        # always be present in SELECT if an aggregation function is used
        if not db_engine_spec.allows_hidden_orderby_agg:
            select_exprs = remove_duplicates(select_exprs + orderby_exprs)

        qry = sa.select(select_exprs)

        tbl, cte = self.get_from_clause(template_processor)

        if groupby_all_columns:
            qry = qry.group_by(*groupby_all_columns.values())

        where_clause_and = []
        having_clause_and = []

        for flt in filter:  # type: ignore
            if not all(flt.get(s) for s in ["col", "op"]):
                continue
            flt_col = flt["col"]
            val = flt.get("val")
            flt_grain = flt.get("grain")
            op = flt["op"].upper()
            col_obj: Optional["TableColumn"] = None
            sqla_col: Optional[Column] = None
            if flt_col == utils.DTTM_ALIAS and is_timeseries and dttm_col:
                col_obj = dttm_col
            elif is_adhoc_column(flt_col):
                try:
                    sqla_col = self.adhoc_column_to_sqla(flt_col, force_type_check=True)
                    applied_adhoc_filters_columns.append(flt_col)
                except ColumnNotFoundException:
                    rejected_adhoc_filters_columns.append(flt_col)
                    continue
            else:
                col_obj = columns_by_name.get(cast(str, flt_col))
            filter_grain = flt.get("grain")

            if get_column_name(flt_col) in removed_filters:
                # Skip generating SQLA filter when the jinja template handles it.
                continue

            if col_obj or sqla_col is not None:
                if sqla_col is not None:
                    pass
                elif col_obj and filter_grain:
                    sqla_col = col_obj.get_timestamp_expression(
                        time_grain=filter_grain, template_processor=template_processor
                    )
                elif col_obj:
                    sqla_col = self.convert_tbl_column_to_sqla_col(
                        tbl_column=col_obj, template_processor=template_processor
                    )
                col_type = col_obj.type if col_obj else None
                col_spec = db_engine_spec.get_column_spec(native_type=col_type)
                is_list_target = op in (
                    utils.FilterOperator.IN.value,
                    utils.FilterOperator.NOT_IN.value,
                )

                col_advanced_data_type = col_obj.advanced_data_type if col_obj else ""

                if col_spec and not col_advanced_data_type:
                    target_generic_type = col_spec.generic_type
                else:
                    target_generic_type = GenericDataType.STRING
                eq = self.filter_values_handler(
                    values=val,
                    operator=op,
                    target_generic_type=target_generic_type,
                    target_native_type=col_type,
                    is_list_target=is_list_target,
                    db_engine_spec=db_engine_spec,
                )
                if (
                    col_advanced_data_type != ""
                    and feature_flag_manager.is_feature_enabled(
                        "ENABLE_ADVANCED_DATA_TYPES"
                    )
                    and col_advanced_data_type in ADVANCED_DATA_TYPES
                ):
                    values = eq if is_list_target else [eq]  # type: ignore
                    bus_resp: AdvancedDataTypeResponse = ADVANCED_DATA_TYPES[
                        col_advanced_data_type
                    ].translate_type(
                        {
                            "type": col_advanced_data_type,
                            "values": values,
                        }
                    )
                    if bus_resp["error_message"]:
                        raise AdvancedDataTypeResponseError(
                            _(bus_resp["error_message"])
                        )

                    where_clause_and.append(
                        ADVANCED_DATA_TYPES[col_advanced_data_type].translate_filter(
                            sqla_col, op, bus_resp["values"]
                        )
                    )
                elif is_list_target:
                    assert isinstance(eq, (tuple, list))
                    if len(eq) == 0:
                        raise QueryObjectValidationError(
                            _("Filter value list cannot be empty")
                        )
                    if len(eq) > len(
                        eq_without_none := [x for x in eq if x is not None]
                    ):
                        is_null_cond = sqla_col.is_(None)
                        if eq:
                            cond = or_(is_null_cond, sqla_col.in_(eq_without_none))
                        else:
                            cond = is_null_cond
                    else:
                        cond = sqla_col.in_(eq)
                    if op == utils.FilterOperator.NOT_IN.value:
                        cond = ~cond
                    where_clause_and.append(cond)
                elif op == utils.FilterOperator.IS_NULL.value:
                    where_clause_and.append(sqla_col.is_(None))
                elif op == utils.FilterOperator.IS_NOT_NULL.value:
                    where_clause_and.append(sqla_col.isnot(None))
                elif op == utils.FilterOperator.IS_TRUE.value:
                    where_clause_and.append(sqla_col.is_(True))
                elif op == utils.FilterOperator.IS_FALSE.value:
                    where_clause_and.append(sqla_col.is_(False))
                else:
                    if (
                        op
                        not in {
                            utils.FilterOperator.EQUALS.value,
                            utils.FilterOperator.NOT_EQUALS.value,
                        }
                        and eq is None
                    ):
                        raise QueryObjectValidationError(
                            _(
                                "Must specify a value for filters "
                                "with comparison operators"
                            )
                        )
                    if op == utils.FilterOperator.EQUALS.value:
                        where_clause_and.append(sqla_col == eq)
                    elif op == utils.FilterOperator.NOT_EQUALS.value:
                        where_clause_and.append(sqla_col != eq)
                    elif op == utils.FilterOperator.GREATER_THAN.value:
                        where_clause_and.append(sqla_col > eq)
                    elif op == utils.FilterOperator.LESS_THAN.value:
                        where_clause_and.append(sqla_col < eq)
                    elif op == utils.FilterOperator.GREATER_THAN_OR_EQUALS.value:
                        where_clause_and.append(sqla_col >= eq)
                    elif op == utils.FilterOperator.LESS_THAN_OR_EQUALS.value:
                        where_clause_and.append(sqla_col <= eq)
                    elif op in {
                        utils.FilterOperator.ILIKE.value,
                        utils.FilterOperator.LIKE.value,
                    }:
                        if target_generic_type != GenericDataType.STRING:
                            sqla_col = sa.cast(sqla_col, sa.String)

                        if op == utils.FilterOperator.LIKE.value:
                            where_clause_and.append(sqla_col.like(eq))
                        else:
                            where_clause_and.append(sqla_col.ilike(eq))
                    elif (
                        op == utils.FilterOperator.TEMPORAL_RANGE.value
                        and isinstance(eq, str)
                        and col_obj is not None
                    ):
                        _since, _until = get_since_until_from_time_range(
                            time_range=eq,
                            time_shift=time_shift,
                            extras=extras,
                        )
                        where_clause_and.append(
                            self.get_time_filter(
                                time_col=col_obj,
                                start_dttm=_since,
                                end_dttm=_until,
                                time_grain=flt_grain,
                                label=sqla_col.key,
                                template_processor=template_processor,
                            )
                        )
                    else:
                        raise QueryObjectValidationError(
                            _("Invalid filter operation type: %(op)s", op=op)
                        )
        where_clause_and += self.get_sqla_row_level_filters(template_processor)

        # установим флаг работы с базовым конструктором продуктов
        is_base_product_constructor = False

        #TODO: figure out GenericDataType.STRING
        for selector in selectors:
            if selector['type_selector'] == "Period":
                selected_period = selector.get("selected_period", None)
                if not selected_period or selected_period == NO_SELECTOR:
                    continue
                if PERIOD_COLUMN_NAME in columns_by_name:
                    period_col_obj = columns_by_name.get(cast(str, PERIOD_COLUMN_NAME))
                    period_col_type = period_col_obj.type if period_col_obj else None
                    period_col = self.convert_tbl_column_to_sqla_col(
                        tbl_column=period_col_obj, template_processor=template_processor
                    )
                    period_op = utils.FilterOperator.IN.value
                    period_target_generic_type = GenericDataType.STRING
                    period_is_list_target = period_op in (
                        utils.FilterOperator.IN.value,
                        utils.FilterOperator.NOT_IN.value,
                    )
                    period_values = self.get_period_values(
                        selector=selector,
                        period_column_name=PERIOD_COLUMN_NAME,
                        from_table=tbl,
                    )
                    temp_eq = self.filter_values_handler(
                        values=period_values,
                        operator=period_op,
                        target_generic_type=period_target_generic_type,
                        target_native_type=period_col_type,
                        is_list_target=period_is_list_target,
                        db_engine_spec=db_engine_spec,
                    )
                    where_clause_and.append(period_col.in_(temp_eq))
                # попробуем не выводить ошибку, если нужного столбца для селектора нет (мы же юзаем джинджу)
                #else:
                #    raise QueryObjectValidationError(
                #            _(f'Invalid selector option: period column "{PERIOD_COLUMN_NAME}" does not exsist in selected datasource')
                #        )
            if selector['type_selector'] == "Market":
                selected_markets = selector.get("selected_markets", [])
                if not selected_markets or selected_markets[0] == NO_SELECTOR:
                    continue
                market_col_obj = columns_by_name.get(cast(str, MARKET_COLUMN))
                market_col_type = market_col_obj.type if market_col_obj else None
                market_col = self.convert_tbl_column_to_sqla_col(
                        tbl_column=market_col_obj, template_processor=template_processor
                )
                market_op = utils.FilterOperator.IN.value
                market_target_generic_type = GenericDataType.STRING
                market_is_list_target = market_op in (
                    utils.FilterOperator.IN.value,
                    utils.FilterOperator.NOT_IN.value,
                )
                temp_eq = self.filter_values_handler(
                    values=selected_markets,
                    operator=market_op,
                    target_generic_type=market_target_generic_type,
                    target_native_type=market_col_type,
                    is_list_target=market_is_list_target,
                    db_engine_spec=db_engine_spec,
                )
                where_clause_and.append(market_col.in_(temp_eq))

            if selector['type_selector'] == "Product":
                selected_products = selector.get("selected_products", [])
                if not selected_products or selected_products[0] == NO_SELECTOR:
                    continue
                # для случаев jinja LIKE, если selected_products = [[]], то не добавлять во WHERE product и product100
                if isinstance(selected_products[0], list):
                    is_base_product_constructor = True
                    continue
                # process list of lists in selected_products
                selected_products = flatten_and_unique(selected_products)
                product_col_obj = columns_by_name.get(cast(str, PRODUCT_COLUMN))
                product_col_type = product_col_obj.type if product_col_obj else None
                product_col = self.convert_tbl_column_to_sqla_col(
                        tbl_column=product_col_obj, template_processor=template_processor
                )
                product_op = utils.FilterOperator.IN.value
                product_target_generic_type = GenericDataType.STRING
                product_is_list_target = product_op in (
                    utils.FilterOperator.IN.value,
                    utils.FilterOperator.NOT_IN.value,
                )
                temp_eq = self.filter_values_handler(
                    values=selected_products,
                    operator=product_op,
                    target_generic_type=product_target_generic_type,
                    target_native_type=product_col_type,
                    is_list_target=product_is_list_target,
                    db_engine_spec=db_engine_spec,
                )
                where_clause_and.append(product_col.in_(temp_eq))

        if extras:
            where = extras.get("where")
            if where:
                try:
                    where = template_processor.process_template(f"({where})")
                except TemplateError as ex:
                    raise QueryObjectValidationError(
                        _(
                            "Error in jinja expression in WHERE clause: %(msg)s",
                            msg=ex.message,
                        )
                    ) from ex
                where = self._process_sql_expression(
                    expression=where,
                    database_id=self.database_id,
                    schema=self.schema,
                    template_processor=template_processor,
                )
                where_clause_and += [self.text(where)]
            having = extras.get("having")
            if having:
                try:
                    having = template_processor.process_template(f"({having})")
                except TemplateError as ex:
                    raise QueryObjectValidationError(
                        _(
                            "Error in jinja expression in HAVING clause: %(msg)s",
                            msg=ex.message,
                        )
                    ) from ex
                having = self._process_sql_expression(
                    expression=having,
                    database_id=self.database_id,
                    schema=self.schema,
                    template_processor=template_processor,
                )
                having_clause_and += [self.text(having)]

        if apply_fetch_values_predicate and self.fetch_values_predicate:
            qry = qry.where(
                self.get_fetch_values_predicate(template_processor=template_processor)
            )
        if granularity:
            qry = qry.where(and_(*(time_filters + where_clause_and)))
        else:
            qry = qry.where(and_(*where_clause_and))
        qry = qry.having(and_(*having_clause_and))

        self.make_orderby_compatible(select_exprs, orderby_exprs)

        for col, (orig_col, ascending) in zip(orderby_exprs, orderby):
            if not db_engine_spec.allows_alias_in_orderby and isinstance(col, Label):
                # if engine does not allow using SELECT alias in ORDER BY
                # revert to the underlying column
                col = col.element

            if (
                db_engine_spec.get_allows_alias_in_select(self.database)
                and db_engine_spec.allows_hidden_cc_in_orderby
                and col.name in [select_col.name for select_col in select_exprs]
            ):
                with self.database.get_sqla_engine_with_context() as engine:
                    quote = engine.dialect.identifier_preparer.quote
                    col = literal_column(quote(col.name))
            direction = sa.asc if ascending else sa.desc
            qry = qry.order_by(direction(col))

        if row_limit:
            # если работаем с базовым конструктором продуктов, то не добавляем LIMIT
            if is_base_product_constructor:
                row_limit = None
            qry = qry.limit(row_limit)
        if row_offset:
            qry = qry.offset(row_offset)

        if series_limit and groupby_series_columns:
            if db_engine_spec.allows_joins and db_engine_spec.allows_subqueries:
                # some sql dialects require for order by expressions
                # to also be in the select clause -- others, e.g. vertica,
                # require a unique inner alias
                inner_main_metric_expr = self.make_sqla_column_compatible(
                    main_metric_expr, "mme_inner__"
                )
                inner_groupby_exprs = []
                inner_select_exprs = []
                for gby_name, gby_obj in groupby_series_columns.items():
                    inner = self.make_sqla_column_compatible(gby_obj, gby_name + "__")
                    inner_groupby_exprs.append(inner)
                    inner_select_exprs.append(inner)

                inner_select_exprs += [inner_main_metric_expr]
                subq = sa.select(inner_select_exprs).select_from(tbl)
                inner_time_filter = []

                if dttm_col and not db_engine_spec.time_groupby_inline:
                    inner_time_filter = [
                        self.get_time_filter(
                            time_col=dttm_col,
                            start_dttm=inner_from_dttm or from_dttm,
                            end_dttm=inner_to_dttm or to_dttm,
                            template_processor=template_processor,
                        )
                    ]
                subq = subq.where(and_(*(where_clause_and + inner_time_filter)))
                subq = subq.group_by(*inner_groupby_exprs)

                ob = inner_main_metric_expr
                if series_limit_metric:
                    ob = self._get_series_orderby(
                        series_limit_metric=series_limit_metric,
                        metrics_by_name=metrics_by_name,
                        columns_by_name=columns_by_name,
                        template_processor=template_processor,
                    )
                direction = sa.desc if order_desc else sa.asc
                subq = subq.order_by(direction(ob))
                subq = subq.limit(series_limit)

                on_clause = []
                for gby_name, gby_obj in groupby_series_columns.items():
                    # in this case the column name, not the alias, needs to be
                    # conditionally mutated, as it refers to the column alias in
                    # the inner query
                    col_name = db_engine_spec.make_label_compatible(gby_name + "__")
                    on_clause.append(gby_obj == sa.column(col_name))

                tbl = tbl.join(subq.alias(SERIES_LIMIT_SUBQ_ALIAS), and_(*on_clause))
            else:
                if series_limit_metric:
                    orderby = [
                        (
                            self._get_series_orderby(
                                series_limit_metric=series_limit_metric,
                                metrics_by_name=metrics_by_name,
                                columns_by_name=columns_by_name,
                                template_processor=template_processor,
                            ),
                            not order_desc,
                        )
                    ]

                # run prequery to get top groups
                prequery_obj = {
                    "is_timeseries": False,
                    "row_limit": series_limit,
                    "metrics": metrics,
                    "granularity": granularity,
                    "groupby": groupby,
                    "from_dttm": inner_from_dttm or from_dttm,
                    "to_dttm": inner_to_dttm or to_dttm,
                    "filter": filter,
                    "orderby": orderby,
                    "extras": extras,
                    "columns": get_non_base_axis_columns(columns),
                    "order_desc": True,
                }

                result = self.query(prequery_obj)
                prequeries.append(result.query)
                dimensions = [
                    c
                    for c in result.df.columns
                    if c not in metrics and c in groupby_series_columns
                ]
                top_groups = self._get_top_groups(
                    result.df, dimensions, groupby_series_columns, columns_by_name
                )
                qry = qry.where(top_groups)

        qry = qry.select_from(tbl)

        if is_rowcount:
            if not db_engine_spec.allows_subqueries:
                raise QueryObjectValidationError(
                    _("Database does not support subqueries")
                )
            label = "rowcount"
            col = self.make_sqla_column_compatible(literal_column("COUNT(*)"), label)
            qry = sa.select([col]).select_from(qry.alias("rowcount_qry"))
            labels_expected = [label]

        filter_columns = [flt.get("col") for flt in filter] if filter else []
        rejected_filter_columns = [
            col
            for col in filter_columns
            if col
            and not is_adhoc_column(col)
            and col not in self.column_names
            and col not in applied_template_filters
        ] + rejected_adhoc_filters_columns

        applied_filter_columns = [
            col
            for col in filter_columns
            if col
            and not is_adhoc_column(col)
            and (col in self.column_names or col in applied_template_filters)
        ] + applied_adhoc_filters_columns

        return SqlaQuery(
            applied_template_filters=applied_template_filters,
            cte=cte,
            applied_filter_columns=applied_filter_columns,
            rejected_filter_columns=rejected_filter_columns,
            extra_cache_keys=extra_cache_keys,
            labels_expected=labels_expected,
            sqla_query=qry,
            prequeries=prequeries,
        )
