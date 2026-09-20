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

# ATTENTION: If you change any constants, make sure to also change utils/common.js

# string to use when None values *need* to be converted to/from strings
from enum import Enum
from superset.utils.backports import StrEnum

USER_AGENT = "Apache Superset"

NULL_STRING = "<NULL>"
EMPTY_STRING = "<empty string>"

CHANGE_ME_SECRET_KEY = "CHANGE_ME_TO_A_COMPLEX_RANDOM_SECRET"

# UUID for the examples database
EXAMPLES_DB_UUID = "a2dc77af-e654-49bb-b321-40f6b559a1ee"

PASSWORD_MASK = "X" * 10

NO_TIME_RANGE = "No filter"

QUERY_CANCEL_KEY = "cancel_query"
QUERY_EARLY_CANCEL_KEY = "early_cancel_query"

LRU_CACHE_MAX_SIZE = 256

PARSE_BATCH_SIZE = 1000

class RouteMethod:  # pylint: disable=too-few-public-methods
    """
    Route methods are a FAB concept around ModelView and RestModelView
    classes in FAB. Derivatives can define `include_route_method` and
    `exclude_route_methods` class attribute as a set of methods that
    will or won't get exposed.

    This class is a collection of static constants to reference common
    route methods, namely the ones defined in the base classes in FAB
    """

    # ModelView specific
    ACTION = "action"
    ACTION_POST = "action_post"
    ADD = "add"
    API_CREATE = "api_create"
    API_DELETE = "api_delete"
    API_GET = "api_get"
    API_READ = "api_read"
    API_UPDATE = "api_update"
    DELETE = "delete"
    DOWNLOAD = "download"
    EDIT = "edit"
    LIST = "list"
    SHOW = "show"
    INFO = "info"

    # RestModelView specific
    EXPORT = "export"
    IMPORT = "import_"
    GET = "get"
    GET_LIST = "get_list"
    POST = "post"
    PUT = "put"
    RELATED = "related"
    DISTINCT = "distinct"

    # Commonly used sets
    API_SET = {API_CREATE, API_DELETE, API_GET, API_READ, API_UPDATE}
    CRUD_SET = {ADD, LIST, EDIT, DELETE, ACTION_POST, SHOW}
    RELATED_VIEW_SET = {ADD, LIST, EDIT, DELETE}
    REST_MODEL_VIEW_CRUD_SET = {DELETE, GET, GET_LIST, POST, PUT, INFO}


MODEL_VIEW_RW_METHOD_PERMISSION_MAP = {
    "add": "write",
    "api": "read",
    "api_column_add": "write",
    "api_column_edit": "write",
    "api_create": "write",
    "api_delete": "write",
    "api_get": "read",
    "api_read": "read",
    "api_readvalues": "read",
    "api_update": "write",
    "annotation": "read",
    "delete": "write",
    "download": "read",
    "download_dashboards": "read",
    "edit": "write",
    "list": "read",
    "muldelete": "write",
    "mulexport": "read",
    "show": "read",
    "new": "write",
    "yaml_export": "read",
    "refresh": "write",
}

MODEL_API_RW_METHOD_PERMISSION_MAP = {
    "bulk_delete": "write",
    "delete": "write",
    "distinct": "read",
    "get": "read",
    "get_list": "read",
    "info": "read",
    "post": "write",
    "put": "write",
    "patch" : "write",
    "parse_all": "write",
    "parse_single": "write",
    "related": "read",
    "related_objects": "read",
    "tables": "read",
    "schemas": "read",
    "select_star": "read",
    "table_metadata": "read",
    "table_extra_metadata": "read",
    "test_connection": "write",
    "validate_parameters": "write",
    "favorite_status": "read",
    "add_favorite": "read",
    "remove_favorite": "read",
    "thumbnail": "read",
    "custom_image": "read",
    "import_": "write",
    "refresh": "write",
    "cache_screenshot": "read",
    "screenshot": "read",
    "data": "read",
    "data_from_cache": "read",
    "client_data": "read",
    "get_charts": "read",
    "get_datasets": "read",
    "function_names": "read",
    "available": "read",
    "validate_sql": "read",
    "get_data": "read",
    "samples": "read",
    "delete_ssh_tunnel": "write",
    "get_updated_since": "read",
    "stop_query": "read",
    "get_user_slices": "read",
    "schemas_access_for_file_upload": "read",
    "get_objects": "read",
    "get_all_objects": "read",
    "add_objects": "write",
    "delete_object": "write",
    "copy_dash": "write",
    "get_connection": "write",
    "create": "write",
    "copy": "write",
    "deep_copy": "write",
    "get_list_of_user_selectors": "read",
    "get_list_of_user_custom_selectors": "read",
    "share_all": "write",
    "share_int": "write",
    "get_list_of_release_notes": "read",
    "get_last_release_version" : "read",
    "period_map_find_by_key" : "read",
    "period_map_export_data" : "read",
    "period_map_import_data" : "write",
    "upsert_fact_link_endpoint" : "write",
    "delete_fact_link_endpoint" : "write",
    "create_fact_links_bulk_endpoint": "write",
    "export_fact_folders_data": "read",
    "import_fact_folders_data": "write",
}

EXTRA_FORM_DATA_APPEND_KEYS = {
    "adhoc_filters",
    "filters",
    "interactive_groupby",
    "interactive_highlight",
    "interactive_drilldown",
    "custom_form_data",
}

EXTRA_FORM_DATA_OVERRIDE_REGULAR_MAPPINGS = {
    "granularity_sqla": "granularity",
    "time_column": "time_column",
    "time_grain": "time_grain",
    "time_range": "time_range",
    "time_grain_sqla": "time_grain_sqla",
}

EXTRA_FORM_DATA_OVERRIDE_EXTRA_KEYS = {
    "relative_start",
    "relative_end",
}

EXTRA_FORM_DATA_OVERRIDE_KEYS = (
    set(EXTRA_FORM_DATA_OVERRIDE_REGULAR_MAPPINGS.values())
    | EXTRA_FORM_DATA_OVERRIDE_EXTRA_KEYS
)

PERIOD_MAPPING_SELECTOR = {
            "last_month": {"period_type": "month", "period_count": 1},
            "last_2_month": {"period_type": "month", "period_count": 2},
            "last_3_month": {"period_type": "month", "period_count": 3},
            "last_6_month": {"period_type": "month", "period_count": 6},
            "last_12_month": {"period_type": "month", "period_count": 12},
            "YTD_month": {"period_type": "YTD", "period_count": None},
            "last_week": {"period_type": "week", "period_count": 1},
            "last_4_week": {"period_type": "week", "period_count": 4},
            "last_5_week": {"period_type": "week", "period_count": 5},
            "last_8_week": {"period_type": "week", "period_count": 8},
            "last_9_week": {"period_type": "week", "period_count": 9},
            "last_12_week": {"period_type": "week", "period_count": 12},
            "last_13_week": {"period_type": "week", "period_count": 13},
            "last_26_week": {"period_type": "week", "period_count": 26},
            "last_52_week": {"period_type": "week", "period_count": 52},
            "YTD_week": {"period_type": "YTD", "period_count": None},
        }

MONTH_MAP = {
        'January': '01', 'February': '02', 'March': '03', 'April': '04',
        'May': '05', 'June': '06', 'July': '07', 'August': '08',
        'September': '09', 'October': '10', 'November': '11', 'December': '12'
    }

PERIOD_DEFINITIONS = {
        "last_month": {"label": "Последний месяц", "offset": 0, "unit": "months"},
        "last_2_month": {"label": "Последние 2 месяца", "offset": 1, "unit": "months"},
        "last_3_month": {"label": "Последние 3 месяца", "offset": 2, "unit": "months"},
        "last_6_month": {"label": "Последние 6 месяцев", "offset": 5, "unit": "months"},
        "last_12_month": {"label": "Последние 12 месяцев", "offset": 11, "unit": "months"},
        "YTD_month": {"label": "YTD", "offset": None, "unit": "months"},
        "last_week": {"label": "Последняя неделя", "offset": 0, "unit": "weeks"},
        "last_4_week": {"label": "Последние 4 недели", "offset": 3, "unit": "weeks"},
        "last_5_week": {"label": "Последние 5 недель", "offset": 4, "unit": "weeks"},
        "last_8_week": {"label": "Последние 8 недель", "offset": 7, "unit": "weeks"},
        "last_9_week": {"label": "Последние 9 недель", "offset": 8, "unit": "weeks"},
        "last_12_week": {"label": "Последние 12 недель", "offset": 11, "unit": "weeks"},
        "last_13_week": {"label": "Последние 13 недель", "offset": 12, "unit": "weeks"},
        "last_26_week": {"label": "Последние 26 недель", "offset": 25, "unit": "weeks"},
        "last_52_week": {"label": "Последние 52 недели", "offset": 51, "unit": "weeks"},
        "YTD_week": {"label": "YTD", "offset": None, "unit": "weeks"},
    }

COMPARISON_PERIOD_DEFINITIONS_M = {
            "last_month": 0,
            "last_2_month": 1,
            "last_3_month": 2,
            "last_6_month": 5,
            "last_12_month": 11,
            "YTD": "YTD"
    }

COMPARISON_PERIOD_DEFINITIONS_W = {
                "last_week":  0,
                "last_4_week": 3,
                "last_5_week": 4,
                "last_8_week": 7,
                "last_9_week": 8,
                "last_12_week": 11,
                "last_13_week": 12,
                "last_26_week": 25,
                "last_52_week": 51,
                "YTD": "YTD"
        }

COMPARISON_PERIOD_TYPES = {
            'ANALOGOUS': {
                'value': 'analogous_period_last_year',
                'label': 'Аналогичный период прошлого года'
            },
            'PREVIOUS': {
                'value': 'previous_period',
                'label': 'Предыдущий период'
            }
    }

CUSTOM_PERIOD_SEPARATOR = ':'

FACTS_COLUMNS_MAPPING = {
    "money": "V",
    "box": "U",
    "kgl": "E",
}

# Факты, доступные для сортировки в конструкторе продукта (ext_code из
# bi_fact_list). Временный белый список: когда в справочнике появится флаг
# доступности факта для сортировки, источником правды станет он, а эта
# константа и её зеркало на фронте (SORT_FACT_EXT_CODES) уйдут.
SORTING_FACTS = {"V", "U", "E"}

SELECTOR_COLUMNS = {
        "Period_order": ["per_tag"],
        "Period_order names": ["per_name"],
        "Period": ["per_name", "per_tag", "order_id"],
        "Market": ["mkt_tag", "mkt_name", "mkt_level", "mkt_parent_tag", "mkt_display_order", "order_id"],
        "100_Market": ["mkt_tag", "mkt_name", "mkt_level", "mkt_parent_tag", "mkt_display_order", "order_id"],
        "Product": ["prod_tag", "prod_name", "prod_level", "prod_level_name", "hier_num", "prod_parent_tag", "prod_display_order", "order_id"],
        "100_Product": ["prod_tag", "prod_name", "prod_level", "prod_level_name", "hier_num", "prod_parent_tag", "prod_display_order", "order_id"],
        "Comparison_period": ["per_name", "per_tag", "order_id"]
    } # из каких колонок будет формироваться информация для эиндопинта /check_selectors

TARGET_DATASOURCE_COLUMNS_ADV = {
    "TARGET": ["prod_tag","fulldesc"],
    "RATED": ["U","E","V"],
    "FILTERS": ["order_id","per_tag","mkt_tag"]
} # для продвинутого рейтинга продуктов

TARGET_DATASOURCE_COLUMNS_BASIC = {
    "TARGET": ["prod_tag"],
    "RATED": ["U","E","V"],
    "FILTERS": ["order_id","per_tag","mkt_tag"]
} # для продвинутого рейтинга продуктов

SELECTOR_DATASOURCES = {
            "Period": "period_order", #147,
            "Comparison_period": "period_order", #147,
            "Product": "product2", # 54,
            "100_Product": "product2", # 54,
            "Market": "market_order", #11,
            "100_Market": "market_order", #11
            "prod_chars": "prod_chars",
    } # datasource_id, которые будут использоваться для селекторов эндопинта /check_selectors и /raiting

TARGET_DATASOURCE = {
    "TARGET": "datamart_postview", #261
} # общая таблица (datamart_postview), содержащя все данные (периоды, продукты, маркеты, факты)

# Имена физических таблиц
PRODUCT_ORDER_TABLE_NAME = "product_order"
PRODUCT_TABLE_NAME = "product"
ORDER_TABLE_NAME = "order"

# Маппинг физических колонок таблицы product → алиасы виртуального датасета
PRODUCT_COLUMNS_RAW_TO_ALIAS: dict[str, str] = {
    "tag":            "prod_tag",
    "fulldesc":       "prod_name",
    "hier_level_num": "prod_level",
    "hier_level_name":"prod_level_name",
    "hier_num":       "hier_num",
    "parent_tag":     "prod_parent_tag",
}

# Физические имена ключевых колонок в таблице product
PROD_LEVEL_RAW_COLUMN = "hier_level_num"   # вместо PROD_LEVEL_COLUMN для raw-запросов
PROD_ORDER_RAW_COLUMN = "display_order"     # вместо PROD_DISPLAY_ORDER_COLUMN

# Физические имена ключевых колонок в таблице product для raw-запросов
PRODUCT_HIERARCHIES_RAW_TO_ALIAS: dict[str, str] = {
    "fulldesc":       "prod_name",
    "hier_num":       "hier_num",
    "hier_level_num": "prod_level",
    "hier_level_name":"prod_level_name",
}

# Колонки product_order
PRODUCT_ORDER_SELECTOR_COLUMNS = [
    "prod_tag",
    "prod_name", 
    "prod_short_name",
    "prod_level",
    "prod_level_name",
    "hier_num",
    "prod_parent_tag",
    "order_id",
    "prod_display_order",
]

# Имена физических таблиц
MARKET_ORDER_TABLE_NAME = "market_order"

# Колонки market_order
MARKET_ORDER_SELECTOR_COLUMNS = [
    "mkt_tag",
    "mkt_name",
    "mkt_level",
    #"mkt_level_name",
    "mkt_parent_tag",
    "order_id",
    "mkt_display_order",
]

SOFT_CHARS_ORDER_TABLE = "soft_chars_order"

PERIOD_ORDER_TABLE_NAME = "period_order"

PERIOD_ORDER_SELECTOR_COLUMNS = [
    "per_name",
    "per_tag",
    "order_id",
]

PRODUCT_ORDER_HIERARCHIES_COLUMNS = [
    "prod_name",
    "hier_num",
    "prod_level",
    "prod_level_name",
]

class SelectorKeys:
    """Константы для ключей селекторов в SQL генерации"""
    PRODUCTS = "products"
    PRODUCTS_100 = "products_100"
    PERIOD = "period"
    COMPARISON_PERIOD = "comparison_period"
    MARKETS = "markets"
    MARKETS_100 = "markets_100"

SELECTOR_KEYS = {
    "prod_tag": ("selected_products", "selected_products_100"),
    "mkt_tag":  ("selected_markets", "selected_markets_100"),
    "per_name": ("period_list", "comparison_period_list"),
} # словарь с ключами для селекторов

ALIAS_COLUMNS_FACTS = {
    # cur
    frozenset([SelectorKeys.PRODUCTS, SelectorKeys.MARKETS, SelectorKeys.PERIOD]): "cur",
    frozenset([SelectorKeys.PRODUCTS, SelectorKeys.MARKETS]): "cur",
    frozenset([SelectorKeys.PRODUCTS, SelectorKeys.PERIOD]): "cur",
    frozenset([SelectorKeys.MARKETS, SelectorKeys.PERIOD]): "cur",

    # comp
    frozenset([SelectorKeys.PRODUCTS, SelectorKeys.MARKETS, SelectorKeys.COMPARISON_PERIOD]): "comp",
    frozenset([SelectorKeys.PRODUCTS, SelectorKeys.COMPARISON_PERIOD]): "comp",
    frozenset([SelectorKeys.MARKETS, SelectorKeys.COMPARISON_PERIOD]): "comp",

    # cur_tm
    frozenset([SelectorKeys.PRODUCTS, SelectorKeys.MARKETS_100, SelectorKeys.PERIOD]): "cur_tm",
    frozenset([SelectorKeys.PRODUCTS, SelectorKeys.MARKETS_100]): "cur_tm",
    frozenset([SelectorKeys.MARKETS_100, SelectorKeys.PERIOD]): "cur_tm",

    # comp_tm
    frozenset([SelectorKeys.PRODUCTS, SelectorKeys.MARKETS_100, SelectorKeys.COMPARISON_PERIOD]): "comp_tm",
    frozenset([SelectorKeys.MARKETS_100, SelectorKeys.COMPARISON_PERIOD]): "comp_tm",

    # cur_tp
    frozenset([SelectorKeys.PRODUCTS_100, SelectorKeys.MARKETS, SelectorKeys.PERIOD]): "cur_tp",
    frozenset([SelectorKeys.PRODUCTS_100, SelectorKeys.MARKETS]): "cur_tp",
    frozenset([SelectorKeys.PRODUCTS_100, SelectorKeys.PERIOD]): "cur_tp",

    # comp_tp
    frozenset([SelectorKeys.PRODUCTS_100, SelectorKeys.MARKETS, SelectorKeys.COMPARISON_PERIOD]): "comp_tp",
    frozenset([SelectorKeys.PRODUCTS_100, SelectorKeys.COMPARISON_PERIOD]): "comp_tp",

    # cur_tp_tm
    frozenset([SelectorKeys.PRODUCTS_100, SelectorKeys.MARKETS_100, SelectorKeys.PERIOD]): "cur_tp_tm",
    frozenset([SelectorKeys.PRODUCTS_100, SelectorKeys.MARKETS_100]): "cur_tp_tm",

    # comp_tp_tm
    frozenset([SelectorKeys.PRODUCTS_100, SelectorKeys.MARKETS_100, SelectorKeys.COMPARISON_PERIOD]): "comp_tp_tm",
}

ALIAS_COLUMNS = {
            # cur
            f"{SelectorKeys.PRODUCTS}_{SelectorKeys.MARKETS}": "cur",
            f"{SelectorKeys.PRODUCTS}_{SelectorKeys.PERIOD}": "cur",
            f"{SelectorKeys.MARKETS}_{SelectorKeys.PRODUCTS}": "cur",
            f"{SelectorKeys.MARKETS}_{SelectorKeys.PERIOD}": "cur",

            f"{SelectorKeys.PERIOD}_{SelectorKeys.MARKETS}": "cur",
            f"{SelectorKeys.PERIOD}_{SelectorKeys.PRODUCTS}": "cur",
            # comp
            f"{SelectorKeys.PRODUCTS}_{SelectorKeys.COMPARISON_PERIOD}": "comp",
            f"{SelectorKeys.MARKETS}_{SelectorKeys.COMPARISON_PERIOD}": "comp",
            f"{SelectorKeys.COMPARISON_PERIOD}_{SelectorKeys.PRODUCTS}": "comp",
            f"{SelectorKeys.COMPARISON_PERIOD}_{SelectorKeys.MARKETS}": "comp",
            # cur_tm
            f"{SelectorKeys.PRODUCTS}_{SelectorKeys.MARKETS_100}": "cur_tm",
            f"{SelectorKeys.MARKETS_100}_{SelectorKeys.PRODUCTS}": "cur_tm",
            f"{SelectorKeys.PERIOD}_{SelectorKeys.MARKETS_100}": "cur_tm",
            f"{SelectorKeys.MARKETS_100}_{SelectorKeys.PERIOD}": "cur_tm",
            # comp_tm
            f"{SelectorKeys.COMPARISON_PERIOD}_{SelectorKeys.MARKETS_100}": "comp_tm",
            f"{SelectorKeys.MARKETS_100}_{SelectorKeys.COMPARISON_PERIOD}": "comp_tm",
            # cur_tp
            f"{SelectorKeys.PRODUCTS_100}_{SelectorKeys.MARKETS}": "cur_tp",
            f"{SelectorKeys.PRODUCTS_100}_{SelectorKeys.PERIOD}": "cur_tp",
            f"{SelectorKeys.MARKETS}_{SelectorKeys.PRODUCTS_100}": "cur_tp",
            f"{SelectorKeys.PERIOD}_{SelectorKeys.PRODUCTS_100}": "cur_tp",
            # comp_tp
            f"{SelectorKeys.PRODUCTS_100}_{SelectorKeys.COMPARISON_PERIOD}": "comp_tp",
            f"{SelectorKeys.COMPARISON_PERIOD}_{SelectorKeys.PRODUCTS_100}": "comp_tp",
            # tp_tm
            f"{SelectorKeys.PRODUCTS_100}_{SelectorKeys.MARKETS_100}": "cur_tp_tm",
            f"{SelectorKeys.MARKETS_100}_{SelectorKeys.PRODUCTS_100}": "cur_tp_tm",
        } # алиасы для колонок в запросе base_req для JSON датасета

PRODUCT_HIERARCHIES_COLUMNS = ["PROD_NAME", "HIER_NUM", "PROD_LEVEL", "PROD_LEVEL_NAME", "ORDER_ID"]
PRODUCT_SELECTOR_COLUMNS = ["prod_tag", "prod_name", "prod_level", "prod_level_name", "hier_num", "prod_parent_tag"]

BI_FACTS_COLUMNS_FOR_JSON = [
    "ext_code", "sdesc", "ldesc", "sdesc_ru", "ldesc_ru",
    "calc_rule", "calc_rule_ru", "calc_rule_ecode", "calc_rule_sql",
    "fact_type", "definition", "aggr_per", "aggr_prod", "aggr_mkt",
    "source_data_column", "show_estimation_mark",
    "name_rating", "display_order_rating",
]
EXPORT_IMPORT_BI_FACTS_VERSION = "1.0.2"
EXPORT_IMPORT_FACT_FOLDERS_VERSION = "1.0.0"
IMPORT_STATUS_MAPPING = {
    "CHECKED": "checked",
    "IMPORTED": "imported",
}

# Список колонок для таблицы period_map, тут должны быть все поля, кроме primary_key
PERIOD_MAP_COLUMNS_FOR_JSON = [
    "alias", "period_variant", "period_value", "comparison_period_value",
    "use_alias", "use_last_period_date", "use_label"
]
EXPORT_IMPORT_PERIOD_MAP_VERSION = "1.0.0"
EXPORT_IMPORT_PERIOD_MAP_METADATA = "metadata.yaml"
EXPORT_IMPORT_PERIOD_MAP_DATA = "period_map/mappings.json"

JSON_PREFIX = "json:" # префикс для JSON датасетов
FACT_ID_PREFIX = "fact_" # префикс для фактов в JSON датасете
EXT_CODE_COLUMN = "ext_code" # колонка из внешнего источника, к которой мы применяем SQL формулу SQL_RULE_COLUMN (селектор фактов)
SOURCE_DATA_COLUMN = "source_data_column" # колонка из внешнего источника, к которой мы применяем SQL формулу SQL_RULE_COLUMN (селектор фактов)
SQL_RULE_COLUMN = "calc_rule_sql_parsed" # колонка для селектора факта содержащая формулу SQL для замены
FACT_TYPE_MAPPING = {
    "BASIC": "Базовый",
    "ADVANCED": "Расчётный",
} # соответствие типа факта и его описания и идентификатора в таблице bi_fact_list
COM_ID_COLUMN = "com_id" # колонка с идентификатором компании

PERIOD_COLUMN_NAME = "per_name" # колонка с именем периода
PER_TAG_COLUMN = "PER_TAG" # колонка с идентификаторами периода
MARKET_COLUMN = "mkt_tag" # колонка названием рынков
PRODUCT_COLUMN = "prod_tag" # колонка названием рынков
FULLDESC_COLUMN = "fulldesc" # колонка с полным описанием продукта
FULLDESC_SPLITTED_COLUMN = "fulldesc_splitted" # колонка с полным описанием продукта, но разделенная на части
NO_SELECTOR = "No selector" # состояние селектора - не выбранно
SQL_RULE_COLUMN = "calc_rule_sql_parsed" # колонка для селектора факта содержащая формулу SQL для замены
ID_COLUMN = "id" # айди строки для целевого факта
TARGET_COLUMN_FOR_RULE = "ext_code" # колонка из внешнего источника, к которой мы применяем SQL формулу SQL_RULE_COLUMN (селектор фактов)
MKT_NAME_COLUMN = "MKT_NAME" # колонка с именем рынка
PROD_NAME_COLUMN = "PROD_NAME" # колонка с именем продукта
PROD_LEVEL_NAME_COLUMN = "PROD_LEVEL_NAME" # колонка с именем продукта
PROD_LEVEL_COLUMN = "PROD_LEVEL" # колонка с уровнем продукта
MKT_DISPLAY_ORDER_COLUMN = "MKT_DISPLAY_ORDER" # колонка с порядком сортировки рынков
PROD_DISPLAY_ORDER_COLUMN = "PROD_DISPLAY_ORDER" # колонка с порядком сортировки продуктов
HIER_NUM_COLUMN = "HIER_NUM" # колонка с уровнем иерархии продукта
PROD_HIER_LEVEL_COLUMN = "PROD_HIER_LEVEL" # колонка с уровнем иерархии продукта
ANALOGOUS_PERIOD_MONTHS = 12 # количество месяцев для аналогичного периода
ANALOGOUS_PERIOD_WEEKS = 52 # количество недель для аналогичного периода
DATASOURCE_TYPE = "table" # тип источника данных
PRODUCT_SELECTOR_NAME = "Product" # имя селектора продуктов
PROD_NAME_MOD = "prod_name_mod" # колонка с измененным именем продукта
PROD_LEVEL_NAME_MOD = "prod_level_name_mod" # колонка с измененным именем уровня продукта
CHARS_SELECTOR_NAME = "prod_chars"  # имя селектора плавающих характеристик продуктов

# уникальная колонка в virtual_table_data для маркировки типа периода
VIRTUAL_TABLE_PERIOD_TYPE_COLUMN = "korus_period_type"
VIRTUAL_TABLE_PERIOD_TYPE_CURRENT = "period"
VIRTUAL_TABLE_PERIOD_TYPE_COMPARISON = "comparison_period"
VIRTUAL_TABLE_PERIOD_TYPE_UNKNOWN = "unknown_period"

CHAR_SOFT_EMPTY = "SOFT CHAR WO GROUP"  # Заменитель для пустых значений в характеристиках продуктов

TABLE_COLUMN_TYPE_MAPPING = {
    "iddb": "INT64",
    "order_id": "INT64",
    "com_id": "INT64",
}

COLUMN_MAPPING = {
    "Period": PERIOD_COLUMN_NAME,
    "Market": MARKET_COLUMN,
    "Product": PRODUCT_COLUMN,
} # mapping для колонок в запросе base_req для JSON датасета

WHERE_FILTER_CONDITIONS = {
    PRODUCT_COLUMN: [("Product", "selector_key_only"), ("Market", "all_markets"),       ("Period", "all_periods")],
    MARKET_COLUMN:  [("Product", "all_products"),      ("Market", "selector_key_only"), ("Period", "all_periods")],
    PERIOD_COLUMN_NAME: [("Product", "all_products"),  ("Market", "all_markets"),       ("Period", "selector_key_only")],
} # условия для фильтрации в WHERE для base_req для JSON датасета

LABEL_TRANSFORMATION_RULES = {
    PERIOD_COLUMN_NAME: {
        "cur": "comp",
        "cur_tp": "comp_tp",
        "cur_tm": "comp_tm", 
        "cur_tp_tm": "comp_tp_tm",
        "comp": "comp",
        "comp_tp": "comp_tp",
        "comp_tm": "comp_tm",
    },
    PRODUCT_COLUMN: {
        "cur": "cur_tp",
        "cur_tp": "cur_tp",
        "cur_tm": "cur_tp_tm",
        "cur_tp_tm": "cur_tp_tm",
        "comp": "comp_tp",
        "comp_tp": "comp_tp",
        "comp_tm": "comp_tp_tm",
    },
    MARKET_COLUMN: {
        "cur": "cur_tm",
        "cur_tp": "cur_tp_tm", 
        "cur_tm": "cur_tm",
        "cur_tp_tm": "cur_tp_tm",
        "comp": "comp_tm",
        "comp_tp": "comp_tp_tm",
        "comp_tm": "comp_tm",
    }
}

# порог, после которого имена базовых продуктов уезжают во временную таблицу
BASIC_PROD_NAMES_INLINE_LIMIT = 100

AGG_MAPPING = {
    "Сумма": "SUM",
    "Маскимальные значения переменных": "MAX"
}

AGGR_PER = "aggr_per"
AGGR_MKT = "aggr_mkt"
AGGR_PROD = "aggr_prod"

VALID_AGG_FUNCTIONS = {"SUM", "MAX", "MIN", "AVG", "COUNT"} # валидные функции агрегации

PROD_HIER_SEPARATOR = "|-|"

EXCEL_EXPORT_PERIOD_COL_NAME = "per_short_name"
EXCEL_EXPORT_SHEET_ZOOM = 80
EXCEL_EXPORT_FIRST_COLUMN_WIDTH = 35
EXCEL_EXPORT_COLUMN_WIDTH = 12
# блок параметров: зазор до таблицы и границы ширины столбца со значениями
EXCEL_EXPORT_PARAMS_GAP_WIDTH = 10
EXCEL_EXPORT_PARAMS_VALUE_MIN_WIDTH = 25
EXCEL_EXPORT_PARAMS_VALUE_MAX_WIDTH = 60
# разделитель тысяч и десятичный знак Excel подставляет по локали системы
EXCEL_EXPORT_NUMBER_FORMAT = "#,##0.0"
EXCEL_EXPORT_HISTOGRAM_COLOR = "#ACE0C4"
EXCEL_EXPORT_DEFAULT_REPLACE = "|-|"
EXCEL_EXPORT_DEFAULT_REPLACE_WITH = " "
EXCEL_EXPORT_DEFAULT_REMOVE = "|<--|"
EXCEL_EXPORT_DEFAULT_REPLACE_FORMAT_TYPE = "full"
EXCEL_EXPORT_DEFAULT_REPLACE_FORMAT_LEVEL = 1
EXCEL_EXPORT_MAPPING_SEL_LABELS_TO_DF =  {
    SelectorKeys.MARKETS.upper() : MKT_NAME_COLUMN.lower(),
    SelectorKeys.MARKETS_100.upper() : MKT_NAME_COLUMN.lower(),
    SelectorKeys.PRODUCTS.upper() : FULLDESC_COLUMN.lower(),
    SelectorKeys.PRODUCTS_100.upper() : FULLDESC_COLUMN.lower(),
}
EXCEL_EXPORT_MAPPING_SEL_KEYS_TO_DF =  {
    SelectorKeys.PERIOD.upper() : PERIOD_COLUMN_NAME.lower(),
    SelectorKeys.COMPARISON_PERIOD.upper() : PERIOD_COLUMN_NAME.lower(),
    "comparison period".upper() : PERIOD_COLUMN_NAME.lower(),
    SelectorKeys.MARKETS.upper() : MARKET_COLUMN.lower(),
    SelectorKeys.MARKETS_100.upper() : MARKET_COLUMN.lower(),
    SelectorKeys.PRODUCTS.upper() : PRODUCT_COLUMN.lower(),
    SelectorKeys.PRODUCTS_100.upper() : PRODUCT_COLUMN.lower(),
}
EXCEL_EXPORT_FRONTAGG_TO_BACKAGG = {
    "SUM" : "sum",
    "AVG" : "mean",
    "COUNT" : "count",
    "COUNT_DISTINCT" : "nunique",
    "MIN" : "min",
    "MAX" : "max"
}

PERIOD_DATASET_NAME = "period_order" #147
PERIOD_DATASET_TYPE = "table"

CHART_PREVIEW_DATA = {MARKET_COLUMN:  ["M000000000000000732600000000000001594285"],
                      PRODUCT_COLUMN: ["P000000000000917416200000000015464272892",
                                       "P000000000000631802200000000015561999487",
                                       "P000000000000917416200000000015464267779"],
                      "selected_markets_100": ['M000000000000109278900000000000001410484'],
                      "selected_products_100": ["P000000000000668908100000000010641914974"],
                      "selected_periods": ['W 2024 01', 'W 2024 02', 'W 2024 03', 'W 2024 04', 'W 2024 05', 'W 2024 06', 'W 2024 07', 'W 2024 08', 'W 2024 09', 'W 2024 10', 'W 2024 11', 'W 2024 12', 'W 2024 13', 'W 2024 14', 'W 2024 15', 'W 2024 16', 'W 2024 17', 'W 2024 18', 'W 2024 19', 'W 2024 20', 'W 2024 21', 'W 2024 22', 'W 2024 23', 'W 2024 24', 'W 2024 25'],
                      "selected_comparison_periods": ['W 2023 01', 'W 2023 02', 'W 2023 03', 'W 2023 04', 'W 2023 05', 'W 2023 06', 'W 2023 07', 'W 2023 08', 'W 2023 09', 'W 2023 10', 'W 2023 11', 'W 2023 12', 'W 2023 13', 'W 2023 14', 'W 2023 15', 'W 2023 16', 'W 2023 17', 'W 2023 18', 'W 2023 19', 'W 2023 20', 'W 2023 21', 'W 2023 22', 'W 2023 23', 'W 2023 24', 'W 2023 25']
                    }

class TimeGrain(StrEnum):
    SECOND = "PT1S"
    FIVE_SECONDS = "PT5S"
    THIRTY_SECONDS = "PT30S"
    MINUTE = "PT1M"
    FIVE_MINUTES = "PT5M"
    TEN_MINUTES = "PT10M"
    FIFTEEN_MINUTES = "PT15M"
    THIRTY_MINUTES = "PT30M"
    HALF_HOUR = "PT0.5H"
    HOUR = "PT1H"
    SIX_HOURS = "PT6H"
    DAY = "P1D"
    WEEK = "P1W"
    WEEK_STARTING_SUNDAY = "1969-12-28T00:00:00Z/P1W"
    WEEK_STARTING_MONDAY = "1969-12-29T00:00:00Z/P1W"
    WEEK_ENDING_SATURDAY = "P1W/1970-01-03T00:00:00Z"
    WEEK_ENDING_SUNDAY = "P1W/1970-01-04T00:00:00Z"
    MONTH = "P1M"
    QUARTER = "P3M"
    QUARTER_YEAR = "P0.25Y"
    YEAR = "P1Y"


class PandasAxis(int, Enum):
    ROW = 0
    COLUMN = 1


class PandasPostprocessingCompare(StrEnum):
    DIFF = "difference"
    PCT = "percentage"
    RAT = "ratio"


class CacheRegion(StrEnum):
    DEFAULT = "default"
    DATA = "data"
    THUMBNAIL = "thumbnail"


REGEX_FACT_NAME = r'^(\w+)\(([^)]+)\)$'


# Порог количества элементов в списке, при превышении которого используются
# временные таблицы вместо прямых IN clauses в SQL запросах.
# Для списков больше этого значения создаются временные таблицы в памяти
# и используются JOIN или подзапросы SELECT для оптимизации производительности.
TEMP_TABLE_THRESHOLD = 200

# Размер батча для вставки данных во временные таблицы при оптимизации SQL запросов.
# Данные вставляются порциями этого размера для эффективной работы с большими списками.
TEMP_TABLE_BATCH_SIZE = 5000

# Размер порции значений для IN, чтобы запрос не превысил max_query_size
# ClickHouse (262144 байта).
IN_CLAUSE_BATCH_SIZE = 3000


class AppStringEnum(str, Enum):
    """Base Enum class for strings"""

    def __str__(self):
        return self.value


class AppNumberEnum(int, Enum):
    """Base Enum class for int's"""

    def __str__(self):
        return str(self.value)
