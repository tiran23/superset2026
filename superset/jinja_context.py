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
"""Defines the templating context for SQL Lab"""
import logging
import json
import re
from datetime import datetime
from collections import defaultdict
from functools import lru_cache, partial
from typing import Any, Callable, cast, Optional, TYPE_CHECKING, TypedDict, Union

import sqlalchemy as sa
import dateutil
from flask import current_app, g, has_request_context, request, session
from flask_babel import gettext as _
from jinja2 import DebugUndefined, Environment
from jinja2.sandbox import SandboxedEnvironment
from sqlalchemy.engine.interfaces import Dialect
from sqlalchemy.sql.expression import bindparam
from sqlalchemy.types import String
from superset.exceptions import SupersetSecurityException
from superset.commands.dataset.exceptions import DatasetNotFoundError
from superset.constants import LRU_CACHE_MAX_SIZE, PERIOD_COLUMN_NAME, PERIOD_MAPPING_SELECTOR, SELECTOR_DATASOURCES, DATASOURCE_TYPE, COMPARISON_PERIOD_TYPES
from superset.exceptions import SupersetTemplateException
from superset.extensions import feature_flag_manager
from superset.utils.core import (
    convert_legacy_filters_into_adhoc,
    get_user,
    merge_extra_filters,
    flatten_and_unique,
)
from superset.constants import (
    PERIOD_COLUMN_NAME,
    MARKET_COLUMN,
    PRODUCT_COLUMN,
    NO_SELECTOR,
    PROD_NAME_COLUMN,
    PROD_LEVEL_NAME_COLUMN,
    PROD_LEVEL_COLUMN,
    PROD_HIER_LEVEL_COLUMN,
)

if TYPE_CHECKING:
    from superset.connectors.sqla.models import SqlaTable
    from superset.models.core import Database
    from superset.models.sql_lab import Query

NONE_TYPE = type(None).__name__
ALLOWED_TYPES = (
    NONE_TYPE,
    "bool",
    "str",
    "unicode",
    "int",
    "long",
    "float",
    "list",
    "dict",
    "tuple",
    "set",
)
COLLECTION_TYPES = ("list", "dict", "tuple", "set")


@lru_cache(maxsize=LRU_CACHE_MAX_SIZE)
def context_addons() -> dict[str, Any]:
    return current_app.config.get("JINJA_CONTEXT_ADDONS", {})


class Filter(TypedDict):
    op: str  # pylint: disable=C0103
    col: str
    val: Union[None, Any, list[Any]]

class Selector(TypedDict):
    op: str  # pylint: disable=C0103
    col: str
    val: Union[None, Any, list[Any]]
    period_type = Union[None, str]


class ExtraCache:
    """
    Dummy class that exposes a method used to store additional values used in
    calculation of query object cache keys.
    """

    # Regular expression for detecting the presence of templated methods which could
    # be added to the cache key.
    regex = re.compile(
        r"\{\{.*("
        r"current_user_id\(.*\)|"
        r"current_username\(.*\)|"
        r"cache_key_wrapper\(.*\)|"
        r"url_param\(.*\)"
        r").*\}\}"
    )

    def __init__(
        self,
        extra_cache_keys: Optional[list[Any]] = None,
        applied_filters: Optional[list[str]] = None,
        removed_filters: Optional[list[str]] = None,
        dialect: Optional[Dialect] = None,
    ):
        self.extra_cache_keys = extra_cache_keys
        self.applied_filters = applied_filters if applied_filters is not None else []
        self.removed_filters = removed_filters if removed_filters is not None else []
        self.dialect = dialect

    def current_user_id(self, add_to_cache_keys: bool = True) -> Optional[int]:
        """
        Return the user ID of the user who is currently logged in.

        :param add_to_cache_keys: Whether the value should be included in the cache key
        :returns: The user ID
        """

        if user := get_user():
            if add_to_cache_keys:
                self.cache_key_wrapper(user.id)
            return user.id
        return None

    def current_username(self, add_to_cache_keys: bool = True) -> Optional[str]:
        """
        Return the username of the user who is currently logged in.

        :param add_to_cache_keys: Whether the value should be included in the cache key
        :returns: The username
        """

        if g.user and hasattr(g.user, "username"):
            if add_to_cache_keys:
                self.cache_key_wrapper(g.user.username)
            return g.user.username
        return None

    def cache_key_wrapper(self, key: Any) -> Any:
        """
        Adds values to a list that is added to the query object used for calculating a
        cache key.

        This is needed if the following applies:
            - Caching is enabled
            - The query is dynamically generated using a jinja template
            - A `JINJA_CONTEXT_ADDONS` or similar is used as a filter in the query

        :param key: Any value that should be considered when calculating the cache key
        :return: the original value ``key`` passed to the function
        """
        if self.extra_cache_keys is not None:
            self.extra_cache_keys.append(key)
        return key

    def url_param(
        self,
        param: str,
        default: Optional[str] = None,
        add_to_cache_keys: bool = True,
        escape_result: bool = True,
    ) -> Optional[str]:
        """
        Read a url or post parameter and use it in your SQL Lab query.

        When in SQL Lab, it's possible to add arbitrary URL "query string" parameters,
        and use those in your SQL code. For instance you can alter your url and add
        `?foo=bar`, as in `{domain}/sqllab?foo=bar`. Then if your query is
        something like SELECT * FROM foo = '{{ url_param('foo') }}', it will be parsed
        at runtime and replaced by the value in the URL.

        As you create a visualization form this SQL Lab query, you can pass parameters
        in the explore view as well as from the dashboard, and it should carry through
        to your queries.

        Default values for URL parameters can be defined in chart metadata by adding the
        key-value pair `url_params: {'foo': 'bar'}`

        :param param: the parameter to lookup
        :param default: the value to return in the absence of the parameter
        :param add_to_cache_keys: Whether the value should be included in the cache key
        :param escape_result: Should special characters in the result be escaped
        :returns: The URL parameters
        """

        # pylint: disable=import-outside-toplevel
        from superset.views.utils import get_form_data

        if has_request_context() and request.args.get(param):
            return request.args.get(param, default)

        form_data, _ = get_form_data()
        url_params = form_data.get("url_params") or {}
        result = url_params.get(param, default)
        if result and escape_result and self.dialect:
            # use the dialect specific quoting logic to escape string
            result = String().literal_processor(dialect=self.dialect)(value=result)[
                1:-1
            ]
        if add_to_cache_keys:
            self.cache_key_wrapper(result)
        return result
    
    def selector_values(
            self, column: str, default: Optional[str] = None, remove_filter: bool = False, period_type: Optional[str] = None
        ) -> list[Selector]:
        
        from superset.views.utils import get_queries
        import logging
        
        logger = logging.getLogger(__name__)
        
        return_val: list[Any] = []
        queries = get_queries()
        
        if isinstance(queries, list):
            for query in queries:
                selectors = query.get("selectors", []) if query else []
                restriction = query["rls_restriction"]
                if len(restriction) > 0:
                    selector_filters = [{"col": restriction["column"], "val": restriction["value"]}]
                else:
                    selector_filters = []
                filters = self.process_selectors(selectors, column, period_type, selector_filters)
                return_val.extend(filters)
        elif isinstance(queries, dict):
            selectors = queries.get("selectors", [])
            restriction = queries["rls_restriction"]
            if len(restriction) > 0:
                selector_filters = [{"col": restriction["column"], "val": restriction["value"]}]
            else:
                selector_filters = []
            filters = self.process_selectors(selectors, column, period_type, selector_filters)
            return_val.extend(filters)
        else:
            logger.warning(f"Unexpected queries type: {type(queries)}")

        if (not return_val) and default:
            return_val = [default]
        
        return return_val


    def process_selectors(
            self, 
            selectors: list[dict], 
            column: str, 
            period_type: Optional[str] = None, 
            selector_filters: Optional[list[dict]] = None,
            group_by_period: bool = False
            ) -> list[Any]:
        
        from superset.daos.datasource import DatasourceDAO
        from superset.utils.core import DatasourceType, get_dataset_by_name
        from superset.commands.exceptions import DatasourceNotFoundValidationError
        from superset.views.utils import get_datasource
        import logging

        logger = logging.getLogger(__name__)

        COLUMN_MAPPING = {
            "Period": PERIOD_COLUMN_NAME,
            "Market": MARKET_COLUMN,
            "Product": PRODUCT_COLUMN,
            "100_Market": "mkt_total_tag",
            "100_Product": "prod_total_tag",
            "Comparison Period": PERIOD_COLUMN_NAME,
        }

        LIST_VALUE_KEYS = [
            "selected_markets",
            "selected_products",
            "selected_markets_100",
            "selected_products_100",
            "basic_selected_products",
            "basic_selected_products_100",
        ]

        SINGLE_VALUE_KEYS = [
            "selected_period",
            "selected_comparison_period",
            "selected_fact",
        ]

        filter_list = []
        period_list = []
        period_selector_value = None
        comparison_period_value = ""
        has_comparison_period = False
        
        for s in selectors:
            type_selector = s.get("type_selector")
            col = COLUMN_MAPPING.get(type_selector)
            
            if not col:
                continue
            
            for key, value in s.items():
                if key in LIST_VALUE_KEYS and isinstance(value, list):
                    if key in ["basic_selected_products", "basic_selected_products_100"] and value != [NO_SELECTOR]:
                        product_type = "100_" if key == "basic_selected_products_100" else ""
                        
                        # добавляем фильтр по PROD_NAME
                        prod_name_values = list(set([v[PROD_NAME_COLUMN] for v in value]))
                        filter_list.append({
                            "col": PROD_NAME_COLUMN.lower(), 
                            "op": "IN", 
                            "val": prod_name_values,
                            "period_type": f"basic_{product_type}products_name"
                        })
                        
                        # добавляем фильтр по PROD_LEVEL
                        prod_level_values = list(set([v[PROD_LEVEL_COLUMN] for v in value]))
                        filter_list.append({
                            "col": PROD_LEVEL_COLUMN.lower(), 
                            "op": "IN", 
                            "val": prod_level_values,
                            "period_type": f"basic_{product_type}products_level"
                        })

                        # добавляем фильтр по PROD_HIER_LEVEL
                        prod_hier_level_values = list(set([v[PROD_HIER_LEVEL_COLUMN] for v in value]))
                        filter_list.append({
                            "col": PROD_HIER_LEVEL_COLUMN.lower(), 
                            "op": "IN", 
                            "val": prod_hier_level_values,
                            "period_type": f"basic_{product_type}products_hier_level"
                        })
                        continue

                    # пропускаем вложенные списки для обычных селекторов
                    elif key in ["selected_products", "selected_products_100"] and value and isinstance(value[0], list):
                        continue
                    
                    # обрабатываем не вложенные продукты
                    else:
                        cleaned_values = [v for v in value if v != NO_SELECTOR]
                        if cleaned_values:
                            filter_list.append({
                                "col": col, 
                                "op": "IN", 
                                "val": sorted(set(cleaned_values)), 
                                "period_type": None
                            })

                elif key in SINGLE_VALUE_KEYS and isinstance(value, str) and value != NO_SELECTOR:
                    if key == "selected_period":
                        period_selector_value = value
                        # может зациклиться если источник данных для графика и источник данных для получения значений периода будут одинаковыми
                        # можно просто склонировать источник данных (создать аналогичный датасет) и указать его номер в этой переменной, тогда периоды с графика не будут конфликтовать с  периодами в отдельном датасете
                        datasource_id = get_dataset_by_name(SELECTOR_DATASOURCES.get("Period")) # источник datasource_id - должна быть не виртуальная таблица
                        current_datasource = get_datasource().get("id")
                        
                        if str(current_datasource) == str(datasource_id):
                            raise DatasourceNotFoundValidationError(
                                "Data source for calculating date and data source for request match - they need to be different."
                                )
                                
                        datasource = DatasourceDAO.get_datasource(
                                DatasourceType(DATASOURCE_TYPE), # DATASOURCE_TYPE - тут должен быть таблицей или тем, где лежит колонка с периодами
                                datasource_id
                            )
                        datasource.raise_for_access()

                        period_selector_type = s.get("period_selector_type")

                        if period_selector_type == 'Predefined':
                            if value in PERIOD_MAPPING_SELECTOR:
                                period_list = datasource.get_periods_by_selected_value(
                                    selected_period=value,
                                    period_column_name=PERIOD_COLUMN_NAME.upper(),
                                    selector_filters=selector_filters
                                )
                        elif period_selector_type == 'Custom':
                            period_list = datasource.get_custom_periods_by_selected_value(
                                selected_period=value,
                                period_column_name=PERIOD_COLUMN_NAME.upper(),
                                selector_filters=selector_filters
                            )
                        else:
                            raise ValueError(f"Unexpected period selector type: {period_selector_type}")

                        if period_list:
                            filter_list.append({"col": col, "op": "IN", "val": sorted(set(period_list)), "period_type": "normal"})
                    
                    elif key == "selected_comparison_period":
                        has_comparison_period = True
                        comparison_period_value = value
                        comparison_period_selector_type = s.get("comparison_period_selector_type")
            
    
        if has_comparison_period and period_list:
            comparison_period_list = []

            if comparison_period_selector_type == 'Predefined':
                if comparison_period_value == COMPARISON_PERIOD_TYPES['ANALOGOUS']['value']:
                    comparison_period_list = datasource.get_comparison_periods_year_analogous(
                        selected_periods=period_list,
                        period_column_name=PERIOD_COLUMN_NAME.upper(),
                        selector_filters=selector_filters
                    )
                elif comparison_period_value == COMPARISON_PERIOD_TYPES['PREVIOUS']['value']:
                    if group_by_period and period_selector_value in ('YTD_month', 'YTD_week'):
                        comparison_period_list = datasource.get_comparison_periods_year_analogous(
                            selected_periods=period_list,
                            period_column_name=PERIOD_COLUMN_NAME.upper(),
                            selector_filters=selector_filters
                        )
                    else:
                        comparison_period_list = datasource.get_comparison_periods_previous(
                            selected_periods=period_list,
                            period_column_name=PERIOD_COLUMN_NAME.upper(),
                            selector_filters=selector_filters,
                            group_by_period=group_by_period
                        )
            elif comparison_period_selector_type == 'Custom':
                comparison_period_list = datasource.get_custom_periods_by_selected_value(
                    selected_period=comparison_period_value,
                    period_column_name=PERIOD_COLUMN_NAME.upper(),
                    selector_filters=selector_filters
                )
            else:
                raise ValueError(f"Unexpected comparison period selector type: {comparison_period_selector_type}")

            comparison_col = COLUMN_MAPPING.get("Comparison Period")

            if comparison_col and comparison_period_list:
                filter_list.append({"col": comparison_col, "op": "IN", "val": sorted(set(comparison_period_list)), "period_type": "comparison"})
                        
        
        #add rls_restriction to a filter
        if selector_filters:
            rls_column = selector_filters[0]["col"]        
            rls_value = selector_filters[0]["val"]
            filter_list.append({"col": rls_column, "op": "IN", "val": sorted(set([rls_value])), "period_type": "rls_value"})

        
        return_val = []
        for flt in filter_list:
            if period_type and flt.get("period_type") != period_type:
                continue

            col = flt.get("col")
            val = flt.get("val")
            if col == column:
                if isinstance(val, list):
                    return_val.extend(val)
                elif val:
                    return_val.append(val)
        
        return return_val


    def filter_values(
        self, column: str, default: Optional[str] = None, remove_filter: bool = False
    ) -> list[Any]:
        """Gets a values for a particular filter as a list

        This is useful if:
            - you want to use a filter component to filter a query where the name of
             filter component column doesn't match the one in the select statement
            - you want to have the ability for filter inside the main query for speed
            purposes

        Usage example::

            SELECT action, count(*) as times
            FROM logs
            WHERE
                action in ({{ "'" + "','".join(filter_values('action_type')) + "'" }})
            GROUP BY action

        :param column: column/filter name to lookup
        :param default: default value to return if there's no matching columns
        :param remove_filter: When set to true, mark the filter as processed,
            removing it from the outer query. Useful when a filter should
            only apply to the inner query
        :return: returns a list of filter values
        """
        return_val: list[Any] = []
        filters = self.get_filters(column, remove_filter)
        for flt in filters:
            val = flt.get("val")
            if isinstance(val, list):
                return_val.extend(val)
            elif val:
                return_val.append(val)

        if (not return_val) and default:
            # If no values are found, return the default provided.
            return_val = [default]

        return return_val

    def get_filters(self, column: str, remove_filter: bool = False) -> list[Filter]:
        """Get the filters applied to the given column. In addition
           to returning values like the filter_values function
           the get_filters function returns the operator specified in the explorer UI.

        This is useful if:
            - you want to handle more than the IN operator in your SQL clause
            - you want to handle generating custom SQL conditions for a filter
            - you want to have the ability for filter inside the main query for speed
            purposes

        Usage example::


            WITH RECURSIVE
                superiors(employee_id, manager_id, full_name, level, lineage) AS (
                SELECT
                    employee_id,
                    manager_id,
                    full_name,
                1 as level,
                employee_id as lineage
                FROM
                    employees
                WHERE
                1=1
                {# Render a blank line #}
                {%- for filter in get_filters('full_name', remove_filter=True) -%}
                {%- if filter.get('op') == 'IN' -%}
                    AND
                    full_name IN ( {{ "'" + "', '".join(filter.get('val')) + "'" }} )
                {%- endif -%}
                {%- if filter.get('op') == 'LIKE' -%}
                    AND
                    full_name LIKE {{ "'" + filter.get('val') + "'" }}
                {%- endif -%}
                {%- endfor -%}
                UNION ALL
                    SELECT
                        e.employee_id,
                        e.manager_id,
                        e.full_name,
                s.level + 1 as level,
                s.lineage
                    FROM
                        employees e,
                    superiors s
                    WHERE s.manager_id = e.employee_id
            )


            SELECT
                employee_id, manager_id, full_name, level, lineage
            FROM
                superiors
            order by lineage, level

        :param column: column/filter name to lookup
        :param remove_filter: When set to true, mark the filter as processed,
            removing it from the outer query. Useful when a filter should
            only apply to the inner query
        :return: returns a list of filters
        """
        # pylint: disable=import-outside-toplevel
        from superset.utils.core import FilterOperator
        from superset.views.utils import get_form_data

        form_data, _ = get_form_data()
        convert_legacy_filters_into_adhoc(form_data)
        merge_extra_filters(form_data)

        filters: list[Filter] = []

        for flt in form_data.get("adhoc_filters", []):
            val: Union[Any, list[Any]] = flt.get("comparator")
            op: str = flt["operator"].upper() if flt.get("operator") else None
            # fltOpName: str = flt.get("filterOptionName")
            if (
                flt.get("expressionType") == "SIMPLE"
                and flt.get("clause") == "WHERE"
                and flt.get("subject") == column
                and val
            ):
                if remove_filter:
                    if column not in self.removed_filters:
                        self.removed_filters.append(column)
                if column not in self.applied_filters:
                    self.applied_filters.append(column)

                if op in (
                    FilterOperator.IN.value,
                    FilterOperator.NOT_IN.value,
                ) and not isinstance(val, list):
                    val = [val]

                filters.append({"op": op, "col": column, "val": val})

        return filters


def safe_proxy(func: Callable[..., Any], *args: Any, **kwargs: Any) -> Any:
    return_value = func(*args, **kwargs)
    value_type = type(return_value).__name__
    if value_type not in ALLOWED_TYPES:
        raise SupersetTemplateException(
            _(
                "Unsafe return type for function %(func)s: %(value_type)s",
                func=func.__name__,
                value_type=value_type,
            )
        )
    if value_type in COLLECTION_TYPES:
        try:
            return_value = json.loads(json.dumps(return_value))
        except TypeError as ex:
            raise SupersetTemplateException(
                _(
                    "Unsupported return value for method %(name)s",
                    name=func.__name__,
                )
            ) from ex

    return return_value


def validate_context_types(context: dict[str, Any]) -> dict[str, Any]:
    for key in context:
        arg_type = type(context[key]).__name__
        if arg_type not in ALLOWED_TYPES and key not in context_addons():
            if arg_type == "partial" and context[key].func.__name__ == "safe_proxy":
                continue
            raise SupersetTemplateException(
                _(
                    "Unsafe template value for key %(key)s: %(value_type)s",
                    key=key,
                    value_type=arg_type,
                )
            )
        if arg_type in COLLECTION_TYPES:
            try:
                context[key] = json.loads(json.dumps(context[key]))
            except TypeError as ex:
                raise SupersetTemplateException(
                    _("Unsupported template value for key %(key)s", key=key)
                ) from ex

    return context


def validate_template_context(
    engine: Optional[str], context: dict[str, Any]
) -> dict[str, Any]:
    if engine and engine in context:
        # validate engine context separately to allow for engine-specific methods
        engine_context = validate_context_types(context.pop(engine))
        valid_context = validate_context_types(context)
        valid_context[engine] = engine_context
        return valid_context

    return validate_context_types(context)


class ApplyFilterMacro:
    def __init__(self, dialect: Dialect, extra_cache: ExtraCache):
        self.dialect = dialect
        self.extra_cache = extra_cache

    def __call__(self, column: str, period_type: Optional[str] = None, table_alias: Optional[str] = None) -> str:
        """
        Generate SQL filter conditions based on selector values.
        
        This macro automatically generates SQL WHERE conditions based on the current
        selector values, eliminating the need for multiple if-else conditions in SQL.
        
        Usage examples in SQL:
        
        # Basic usage
        WHERE {{ apply_filter('prod_level', 'basic_products_level') }}
        
        # Without period type filter
        WHERE {{ apply_filter('market') }}
        
        # With custom table alias
        WHERE {{ apply_filter('market', table_alias='t') }}
        
        # Multiple conditions
        WHERE 
            {{ apply_filter('period', 'normal') }}
            AND {{ apply_filter('market') }}
            AND {{ apply_filter('prod_level', 'basic_products_level') }}
        
        Complete SQL example:
        
        SELECT 
            period,
            market,
            product,
            SUM(sales) as total_sales
        FROM sales_data as dm
        WHERE 
            {{ apply_filter('period', 'normal') }}
            AND {{ apply_filter('market') }}
            AND {{ apply_filter('prod_level', 'basic_products_level') }}
            AND {{ apply_filter('prod_name', 'basic_products_name') }}
        GROUP BY period, market, product
        
        This replaces the need for complex if-else conditions like:
        
        {% if selector_values('period', 'normal') %}
            AND dm.period IN {{ selector_values('period', 'normal')|where_in }}
        {% endif %}
        {% if selector_values('market') %}
            AND dm.market IN {{ selector_values('market')|where_in }}
        {% endif %}
        
        :param column: The column name to filter on
        :param period_type: The type of period filter (optional)
                          - 'normal': Regular period filters
                          - 'comparison': Comparison period filters  
                          - 'basic_products_name': Basic product name filters
                          - 'basic_products_level': Basic product level filters
                          - 'basic_products_hier_level': Basic product hierarchy level filters
                          - 'rls_value': RLS restriction filters
        :param table_alias: The table alias to use (default: "dm")
        :return: SQL condition string with AND + IN operation or empty string if no values found
        """
        values = self.extra_cache.selector_values(column, period_type=period_type)

        if not values:
            return ""

        where_in_macro = WhereInMacro(self.dialect)
        formatted_values = where_in_macro(values)

        return f"AND {table_alias}.{column} IN {formatted_values}" if table_alias else f"AND {column} IN {formatted_values}"
    



class WhereInMacro:  # pylint: disable=too-few-public-methods
    def __init__(self, dialect: Dialect):
        self.dialect = dialect

    def __call__(self, values: list[Any], mark: Optional[str] = None) -> str:
        """
        Given a list of values, build a parenthesis list suitable for an IN expression.

            >>> from sqlalchemy.dialects import mysql
            >>> where_in = WhereInMacro(dialect=mysql.dialect())
            >>> where_in([1, "Joe's", 3])
            (1, 'Joe''s', 3)

        """
        binds = [bindparam(f"value_{i}", value) for i, value in enumerate(values)]
        string_representations = [
            str(
                bind.compile(
                    dialect=self.dialect, compile_kwargs={"literal_binds": True}
                )
            )
            for bind in binds
        ]
        joined_values = ", ".join(string_representations)
        result = f"({joined_values})"

        if mark:
            result += (
                "\n-- WARNING: the `mark` parameter was removed from the `where_in` "
                "macro for security reasons\n"
            )

        return result


class BaseTemplateProcessor:
    """
    Base class for database-specific jinja context
    """

    engine: Optional[str] = None

    # pylint: disable=too-many-arguments
    def __init__(
        self,
        database: "Database",
        query: Optional["Query"] = None,
        table: Optional["SqlaTable"] = None,
        extra_cache_keys: Optional[list[Any]] = None,
        removed_filters: Optional[list[str]] = None,
        applied_filters: Optional[list[str]] = None,
        **kwargs: Any,
    ) -> None:
        self._database = database
        self._query = query
        self._schema = None
        if query and query.schema:
            self._schema = query.schema
        elif table:
            self._schema = table.schema
        self._extra_cache_keys = extra_cache_keys
        self._applied_filters = applied_filters
        self._removed_filters = removed_filters
        self._context: dict[str, Any] = {}
        self.env: Environment = SandboxedEnvironment(undefined=DebugUndefined)
        self.set_context(**kwargs)

        # custom filters
        self.env.filters["where_in"] = WhereInMacro(database.get_dialect())

    def set_context(self, **kwargs: Any) -> None:
        self._context.update(kwargs)
        self._context.update(context_addons())

    def process_template(self, sql: str, **kwargs: Any) -> str:
        """Processes a sql template

        >>> sql = "SELECT '{{ datetime(2017, 1, 1).isoformat() }}'"
        >>> process_template(sql)
        "SELECT '2017-01-01T00:00:00'"
        """
        template = self.env.from_string(sql)
        kwargs.update(self._context)

        context = validate_template_context(self.engine, kwargs)
        return template.render(context)


class JinjaTemplateProcessor(BaseTemplateProcessor):
    def _parse_datetime(self, dttm: str) -> Optional[datetime]:
        """
        Try to parse a datetime and default to None in the worst case.

        Since this may have been rendered by different engines, the datetime may
        vary slightly in format. We try to make it consistent, and if all else
        fails, just return None.
        """
        try:
            return dateutil.parser.parse(dttm)
        except dateutil.parser.ParserError:
            return None

    def set_context(self, **kwargs: Any) -> None:
        super().set_context(**kwargs)
        extra_cache = ExtraCache(
            extra_cache_keys=self._extra_cache_keys,
            applied_filters=self._applied_filters,
            removed_filters=self._removed_filters,
            dialect=self._database.get_dialect(),
        )

        from_dttm = (
            self._parse_datetime(dttm)
            if (dttm := self._context.get("from_dttm"))
            else None
        )
        to_dttm = (
            self._parse_datetime(dttm)
            if (dttm := self._context.get("to_dttm"))
            else None
        )

        dataset_macro_with_context = partial(
            dataset_macro,
            from_dttm=from_dttm,
            to_dttm=to_dttm,
        )
        self._context.update(
            {
                "url_param": partial(safe_proxy, extra_cache.url_param),
                "current_user_id": partial(safe_proxy, extra_cache.current_user_id),
                "current_username": partial(safe_proxy, extra_cache.current_username),
                "cache_key_wrapper": partial(safe_proxy, extra_cache.cache_key_wrapper),
                "filter_values": partial(safe_proxy, extra_cache.filter_values),
                "selector_values": partial(safe_proxy, extra_cache.selector_values),
                "get_filters": partial(safe_proxy, extra_cache.get_filters),
                "dataset": partial(safe_proxy, dataset_macro_with_context),
                "apply_filter": partial(safe_proxy, ApplyFilterMacro(self._database.get_dialect(), extra_cache)),
            }
        )


class NoOpTemplateProcessor(BaseTemplateProcessor):
    def process_template(self, sql: str, **kwargs: Any) -> str:
        """
        Makes processing a template a noop
        """
        return sql


class PrestoTemplateProcessor(JinjaTemplateProcessor):
    """Presto Jinja context

    The methods described here are namespaced under ``presto`` in the
    jinja context as in ``SELECT '{{ presto.some_macro_call() }}'``
    """

    engine = "presto"

    def set_context(self, **kwargs: Any) -> None:
        super().set_context(**kwargs)
        self._context[self.engine] = {
            "first_latest_partition": partial(safe_proxy, self.first_latest_partition),
            "latest_partitions": partial(safe_proxy, self.latest_partitions),
            "latest_sub_partition": partial(safe_proxy, self.latest_sub_partition),
            "latest_partition": partial(safe_proxy, self.latest_partition),
        }

    @staticmethod
    def _schema_table(
        table_name: str, schema: Optional[str]
    ) -> tuple[str, Optional[str]]:
        if "." in table_name:
            schema, table_name = table_name.split(".")
        return table_name, schema

    def first_latest_partition(self, table_name: str) -> Optional[str]:
        """
        Gets the first value in the array of all latest partitions

        :param table_name: table name in the format `schema.table`
        :return: the first (or only) value in the latest partition array
        :raises IndexError: If no partition exists
        """

        latest_partitions = self.latest_partitions(table_name)
        return latest_partitions[0] if latest_partitions else None

    def latest_partitions(self, table_name: str) -> Optional[list[str]]:
        """
        Gets the array of all latest partitions

        :param table_name: table name in the format `schema.table`
        :return: the latest partition array
        """

        # pylint: disable=import-outside-toplevel
        from superset.db_engine_specs.presto import PrestoEngineSpec

        table_name, schema = self._schema_table(table_name, self._schema)
        return cast(PrestoEngineSpec, self._database.db_engine_spec).latest_partition(
            table_name, schema, self._database
        )[1]

    def latest_sub_partition(self, table_name: str, **kwargs: Any) -> Any:
        table_name, schema = self._schema_table(table_name, self._schema)

        # pylint: disable=import-outside-toplevel
        from superset.db_engine_specs.presto import PrestoEngineSpec

        return cast(
            PrestoEngineSpec, self._database.db_engine_spec
        ).latest_sub_partition(
            table_name=table_name, schema=schema, database=self._database, **kwargs
        )

    latest_partition = first_latest_partition


class HiveTemplateProcessor(PrestoTemplateProcessor):
    engine = "hive"


class TrinoTemplateProcessor(PrestoTemplateProcessor):
    engine = "trino"

    def process_template(self, sql: str, **kwargs: Any) -> str:
        template = self.env.from_string(sql)
        kwargs.update(self._context)

        # Backwards compatibility if migrating from Presto.
        context = validate_template_context(self.engine, kwargs)
        context["presto"] = context["trino"]
        return template.render(context)


DEFAULT_PROCESSORS = {
    "presto": PrestoTemplateProcessor,
    "hive": HiveTemplateProcessor,
    "trino": TrinoTemplateProcessor,
}


@lru_cache(maxsize=LRU_CACHE_MAX_SIZE)
def get_template_processors() -> dict[str, Any]:
    processors = current_app.config.get("CUSTOM_TEMPLATE_PROCESSORS", {})
    for engine, processor in DEFAULT_PROCESSORS.items():
        # do not overwrite engine-specific CUSTOM_TEMPLATE_PROCESSORS
        if engine not in processors:
            processors[engine] = processor

    return processors


def get_template_processor(
    database: "Database",
    table: Optional["SqlaTable"] = None,
    query: Optional["Query"] = None,
    **kwargs: Any,
) -> BaseTemplateProcessor:
    if feature_flag_manager.is_feature_enabled("ENABLE_TEMPLATE_PROCESSING"):
        template_processor = get_template_processors().get(
            database.backend, JinjaTemplateProcessor
        )
    else:
        template_processor = NoOpTemplateProcessor
    return template_processor(database=database, table=table, query=query, **kwargs)


def dataset_macro(
    dataset_id: int,
    include_metrics: bool = False,
    columns: Optional[list[str]] = None,
    from_dttm: Optional[datetime] = None,
    to_dttm: Optional[datetime] = None,
) -> str:
    """
    Given a dataset ID, return the SQL that represents it.

    The generated SQL includes all columns (including computed) by default. Optionally
    the user can also request metrics to be included, and columns to group by.

    The from_dttm and to_dttm parameters are filled in from filter values in explore
    views, and we take them to make those properties available to jinja templates in
    the underlying dataset.
    """
    # pylint: disable=import-outside-toplevel
    from superset.daos.dataset import DatasetDAO

    dataset = DatasetDAO.find_by_id(dataset_id)
    if not dataset:
        raise DatasetNotFoundError(f"Dataset {dataset_id} not found!")

    columns = columns or [column.column_name for column in dataset.columns]
    metrics = [metric.metric_name for metric in dataset.metrics]
    query_obj = {
        "is_timeseries": False,
        "filter": [],
        "metrics": metrics if include_metrics else None,
        "columns": columns,
        "from_dttm": from_dttm,
        "to_dttm": to_dttm,
    }
    sqla_query = dataset.get_query_str_extended(query_obj, mutate=False)
    sql = sqla_query.sql
    return f"(\n{sql}\n) AS dataset_{dataset_id}"
