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
#
# This file is included in the final Docker image and SHOULD be overridden when
# deploying the image to prod. Settings configured here are intended for use in local
# development environments. Also note that superset_config_docker.py is imported
# as a final step as a means to override "defaults" configured here
#
import logging
import os

from celery.schedules import crontab
from flask_caching.backends.filesystemcache import FileSystemCache

# --- ОТЛАДКА: показываем решения FAB по авторизации и трейсбеки AI Insights ---
logging.basicConfig(
    level=logging.DEBUG,
    format="%(asctime)s:%(levelname)s:%(name)s:%(message)s",
)
logging.getLogger("flask_appbuilder").setLevel(logging.DEBUG)
logging.getLogger("superset.ai_insights").setLevel(logging.DEBUG)
logging.getLogger("superset.views.base_api").setLevel(logging.DEBUG)
# шумные логгеры оставляем на INFO, чтобы не захлёстывало вывод
for _noisy in ("urllib3", "sqlalchemy.engine", "werkzeug", "asyncio"):
    logging.getLogger(_noisy).setLevel(logging.WARNING)
# -----------------------------------------------------------------------

logger = logging.getLogger()

DATABASE_DIALECT = os.getenv("DATABASE_DIALECT")
DATABASE_USER = os.getenv("DATABASE_USER")
DATABASE_PASSWORD = os.getenv("DATABASE_PASSWORD")
DATABASE_HOST = os.getenv("DATABASE_HOST")
DATABASE_PORT = os.getenv("DATABASE_PORT")
DATABASE_DB = os.getenv("DATABASE_DB")

EXAMPLES_USER = os.getenv("EXAMPLES_USER")
EXAMPLES_PASSWORD = os.getenv("EXAMPLES_PASSWORD")
EXAMPLES_HOST = os.getenv("EXAMPLES_HOST")
EXAMPLES_PORT = os.getenv("EXAMPLES_PORT")
EXAMPLES_DB = os.getenv("EXAMPLES_DB")

# The SQLAlchemy connection string.
SQLALCHEMY_DATABASE_URI = (
    f"{DATABASE_DIALECT}://"
    f"{DATABASE_USER}:{DATABASE_PASSWORD}@"
    f"{DATABASE_HOST}:{DATABASE_PORT}/{DATABASE_DB}"
)

SQLALCHEMY_EXAMPLES_URI = (
    f"{DATABASE_DIALECT}://"
    f"{EXAMPLES_USER}:{EXAMPLES_PASSWORD}@"
    f"{EXAMPLES_HOST}:{EXAMPLES_PORT}/{EXAMPLES_DB}"
)

REDIS_HOST = os.getenv("REDIS_HOST", "redis")
REDIS_PORT = os.getenv("REDIS_PORT", "6379")
REDIS_CELERY_DB = os.getenv("REDIS_CELERY_DB", "0")
REDIS_RESULTS_DB = os.getenv("REDIS_RESULTS_DB", "1")

RESULTS_BACKEND = FileSystemCache("/app/superset_home/sqllab")

CACHE_CONFIG = {
    "CACHE_TYPE": "RedisCache",
    "CACHE_DEFAULT_TIMEOUT": 300,
    "CACHE_KEY_PREFIX": "superset_",
    "CACHE_REDIS_HOST": REDIS_HOST,
    "CACHE_REDIS_PORT": REDIS_PORT,
    "CACHE_REDIS_DB": REDIS_RESULTS_DB,
}
DATA_CACHE_CONFIG = CACHE_CONFIG

LANGUAGES = {
    "ru": {"flag": "ru", "name": "Русский"},
    "en": {"flag": "us", "name": "English"}
}

BABEL_DEFAULT_LOCALE = "ru"

FEATURE_FLAGS = {
    "ALERT_REPORTS": False,
    "ENABLE_TEMPLATE_PROCESSING": True,
    "HORIZONTAL_FILTER_BAR": True,
    "DASHBOARD_VIRTUALIZATION": True,
    "THUMBNAILS": True,
    "DRILL_BY": True,
    "ALLOW_FULL_CSV_EXPORT": True,
    "CACHE_IMPERSONATION": True,
    "DASHBOARD_FILTERS_EXPERIMENTAL": True,
    "DASHBOARD_NATIVE_FILTERS_SET": True,
    "DASHBOARD_NATIVE_FILTERS": True,
    "DASHBOARD_RBAC": True,
    "AI_INSIGHTS": True,
    }

class CeleryConfig:
    broker_url = f"redis://{REDIS_HOST}:{REDIS_PORT}/{REDIS_CELERY_DB}"
    imports = ("superset.sql_lab",)
    result_backend = f"redis://{REDIS_HOST}:{REDIS_PORT}/{REDIS_RESULTS_DB}"
    worker_prefetch_multiplier = 1
    task_acks_late = False
    beat_schedule = {
        "reports.scheduler": {
            "task": "reports.scheduler",
            "schedule": crontab(minute="*", hour="*"),
        },
        "reports.prune_log": {
            "task": "reports.prune_log",
            "schedule": crontab(minute=10, hour=0),
        },
    }


CELERY_CONFIG = CeleryConfig

ALERT_REPORTS_NOTIFICATION_DRY_RUN = True

WEBDRIVER_BASEURL = "http://superset:8088/"

# The base URL for the email report hyperlinks.
WEBDRIVER_BASEURL_USER_FRIENDLY = WEBDRIVER_BASEURL

#Изменяем лимит графиков на 1 дашборде
SUPERSET_DASHBOARD_POSITION_DATA_LIMIT = 350000

#Временное решение, так лучше не делать
WTF_CSRF_ENABLED = False

SQLLAB_CTAS_NO_LIMIT = True

#
# Optionally import superset_config_docker.py (which will have been included on
# the PYTHONPATH) in order to allow for local settings to be overridden
#
try:
    import superset_config_docker
    from superset_config_docker import *  # noqa

    logger.info(
        f"Loaded your Docker configuration at " f"[{superset_config_docker.__file__}]"
    )
except ImportError:
    logger.info("Using default Docker config...")   

SECRET_KEY = "1Jg37Cwy0y8t9W5D8H+t9vQ9iFUhSNDrwlmwHyNHHyVoeOJLxMtG/iwK"

# Регистрируем ClickHouse dialect для SQLAlchemy (entry point не всегда подхватывается автоматически)
try:
    from sqlalchemy.dialects import registry as _sa_registry
    _sa_registry.register(
        "clickhouse.connect",
        "clickhouse_connect.cc_sqlalchemy.dialect",
        "ClickHouseDialect",
    )
except Exception:
    pass

# --- Keycloak/OIDC block disabled for local dev (missing keycloak_security_manager module) ---
# from keycloak_security_manager import OIDCSecurityManager
# from flask_appbuilder.security.manager import AUTH_OID
#
# AUTH_TYPE = AUTH_OID
# SECRET_KEY: "134jf0329fj3092u098f09ds8fj!@##!"
# OIDC_CLIENT_SECRETS =  '/app/docker/pythonpath_dev/client_secret.json'
# OIDC_ID_TOKEN_COOKIE_SECURE = False
# OIDC_OPENID_REALM: 'code9_demo_1'
# OIDC_INTROSPECTION_AUTH_METHOD: 'client_secret_post'
# CUSTOM_SECURITY_MANAGER = OIDCSecurityManager
# --- end Keycloak block ---


# Will allow user self registration, allowing to create Flask users from Authorized User
AUTH_USER_REGISTRATION = False

AUTH_ROLES_SYNC_AT_LOGIN = False

# The default user self registration role
AUTH_USER_REGISTRATION_ROLE = 'Public'

SESSION_SERVER_SIDE = True
from redis import Redis
SESSION_TYPE = "redis"
SESSION_REDIS = Redis(host=REDIS_HOST, port=REDIS_PORT, db=3)
# sign the session cookie sid
SESSION_USE_SIGNER = True
SESSION_COOKIE_NAME = "session"
from flask_session import RedisSessionInterface
SESSION_INTERFACE = RedisSessionInterface(SESSION_REDIS, use_signer=True, key_prefix="session_",sid_length=20, permanent=True)

# Excel Options: key/value pairs 
# Engine will be passed as kwargs argument to DataFrame.to_excel method.
# Header will be used to create set of header rows
# note: index option should not be overridden
from typing import Any
from superset.korus_plugin.korus_export_enum import ExcelExportHeaderKey, ExcelExportDictKey

EXCEL_EXPORT: dict[str, Any] = {
    ExcelExportDictKey.ENGINE : {
        
    },
    ExcelExportDictKey.HEADER : {
        "COMPANY" : {
            "Type" : ExcelExportHeaderKey.EXPORTDATA,
            "Label" : "Компания:",
            "Location" : "title",
            "Sort" : 10,
        },
        "ORDER" : {
            "Type" : ExcelExportHeaderKey.EXPORTDATA,
            "Label" : "Клиентская база:",
            "Location" : "title",
            "Sort" : 20, 
        },
        "DASHBOARD" : {
            "Type" : ExcelExportHeaderKey.EXPORTDATA,
            "Label" : "Название дашборда:",
            "Location" : "title",
            "Sort" : 30, 
        },
        "CHART" : {
            "Type" : ExcelExportHeaderKey.EXPORTDATA,
            "Label" : "Название графика:",
            "Location" : "title",
            "Sort" : 40,
        },
        "SEPARATOR" : {
            "Type" : ExcelExportHeaderKey.SEPARATOR,
            "Label" : "Выбранные селекторы:",
            "Location" : "",
            "Sort" : 50, 
        },
        "MARKETS" : {
            "Type" : ExcelExportHeaderKey.EXPORTDATA_SELECTOR,
            "Label" : "Рынок",
            "Location" : "label",
            "Sort" : 60, 
        },
        "MARKETS_100" : {
            "Type" : ExcelExportHeaderKey.EXPORTDATA_SELECTOR,
            "Label" : "100% Рынок",
            "Location" : "label",
            "Sort" : 70, 
        },
        "PRODUCTS" :  {
            "Type" : ExcelExportHeaderKey.EXPORTDATA_SELECTOR,
            "Label" : "Продукт",
            "Location" : "label",
            "Sort" : 80, 
        },
        "PRODUCTS_100" : {
            "Type" : ExcelExportHeaderKey.EXPORTDATA_SELECTOR,
            "Label" : "100% Продукт",
            "Location" : "label",
            "Sort" : 90, 
        },
        "PERIOD" : {
            "Type" : ExcelExportHeaderKey.SELECTOR_DATE,
            "Label" : "Период",
            "Location" : "selected_period",
            "Sort" : 100, 
        },
        "COMPARISON PERIOD" : {
            "Type" : ExcelExportHeaderKey.SELECTOR_DATE,
            "Label" : "Период сравнения",
            "Location" : "selected_comparison_period",
            "Sort" : 110, 
        },
    }
}

# Enable Swagger UI
FAB_API_SWAGGER_UI = True

# CSRF time limit (None = no limit)
WTF_CSRF_TIME_LIMIT = None
