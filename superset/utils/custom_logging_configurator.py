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
import logging
import os

import colorlog
import flask.config

from superset.utils.logging_configurator import LoggingConfigurator


class LogColor:
    """Colors for logging"""
    DEBUG = "cyan"
    INFO = "green"
    WARNING = "yellow"
    ERROR = "red"
    CRITICAL = "bold_red"


class CustomLoggingConfigurator(LoggingConfigurator):
    """Custom logging configurator with colored output and file logging"""
    
    def configure_logging(
        self, app_config: flask.config.Config, debug_mode: bool
    ) -> None:
        """Configuration of logging with improved formatting"""
        root_logger = logging.getLogger()

        if root_logger.handlers:
            return

        log_level = os.getenv("APP_LOG_LEVEL", app_config.get("LOG_LEVEL", "DEBUG"))
        root_logger.setLevel(log_level)

        standard_formatter = logging.Formatter(
            fmt="[%(asctime)s] - %(levelname)s - %(process)d - %(name)s:%(lineno)d: %(message)s",
            datefmt="%d.%m.%Y %H:%M:%S",
        )

        colored_formatter = colorlog.ColoredFormatter(
            fmt="%(log_color)s[%(asctime)s] - %(levelname)s - %(process)d - %(name)s:%(lineno)d:%(reset)s %(message)s",
            datefmt="%d.%m.%Y %H:%M:%S",
            log_colors={
                "DEBUG": LogColor.DEBUG,
                "INFO": LogColor.INFO,
                "WARNING": LogColor.WARNING,
                "ERROR": LogColor.ERROR,
                "CRITICAL": LogColor.CRITICAL,
            },
            secondary_log_colors={},
            style="%",
        )

        stream_handler = logging.StreamHandler()
        stream_handler.setLevel(log_level)
        stream_handler.setFormatter(colored_formatter)
        root_logger.addHandler(stream_handler)

        containerized = os.getenv("APP_CONTAINERIZED", "false").lower() == "true"
        if not containerized and (log_path := os.getenv("APP_LOG_PATH")):
            if os.path.isfile(log_path):
                log_dir = os.path.dirname(log_path)
                log_file = log_path
            else:
                log_dir = log_path
                log_file = os.path.join(log_dir, "app.log")

            os.makedirs(log_dir, exist_ok=True)

            file_handler = logging.FileHandler(filename=log_file, encoding="utf-8")
            file_handler.setLevel(log_level)
            file_handler.setFormatter(standard_formatter)
            root_logger.addHandler(file_handler)

        if app_config.get("SILENCE_FAB"):
            logging.getLogger("flask_appbuilder").setLevel(logging.ERROR)

        superset_logger = logging.getLogger("superset")
        superset_logger.setLevel(logging.DEBUG)
        
        logging.getLogger("superset.initialization").setLevel(logging.DEBUG)
        logging.getLogger("superset.app").setLevel(logging.DEBUG)
        logging.getLogger("superset.api").setLevel(logging.DEBUG)
        
        logging.getLogger("urllib3").setLevel(logging.WARNING)
        logging.getLogger("requests").setLevel(logging.WARNING)
        logging.getLogger("werkzeug").setLevel(logging.WARNING)
        logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING)
        logging.getLogger("sqlalchemy.pool").setLevel(logging.WARNING)
        logging.getLogger("celery").setLevel(logging.WARNING)
        logging.getLogger("redis").setLevel(logging.WARNING)

        logging.basicConfig(format=app_config.get("LOG_FORMAT", "%(asctime)s:%(levelname)s:%(name)s:%(message)s"))
        logging.getLogger().setLevel(log_level)

        if app_config.get("ENABLE_TIME_ROTATE"):
            from logging.handlers import TimedRotatingFileHandler
            
            logging.getLogger().setLevel(app_config.get("TIME_ROTATE_LOG_LEVEL", "DEBUG"))
            handler = TimedRotatingFileHandler(
                app_config.get("FILENAME", "superset.log"),
                when=app_config.get("ROLLOVER", "midnight"),
                interval=app_config.get("INTERVAL", 1),
                backupCount=app_config.get("BACKUP_COUNT", 30),
            )
            handler.setFormatter(standard_formatter)
            logging.getLogger().addHandler(handler)

        logging.getLogger(__name__).info("Custom logging was configured successfully")
