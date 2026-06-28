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

import click
from flask.cli import with_appcontext

logger = logging.getLogger(__name__)


@click.group()
def ai_insights() -> None:
    """Команды фичи AI Insights."""


@ai_insights.command()
@with_appcontext
@click.option(
    "--force",
    is_flag=True,
    default=False,
    help="Пересоздать демо-таблицы-источники, даже если они уже есть.",
)
def seed_semantic(force: bool) -> None:
    """Засеять семантический слой: демо-данные + датасет «Прибыль» + дашборд."""
    from superset.ai_insights.semantic import seed_semantic_layer

    result = seed_semantic_layer(force=force)
    click.secho(
        "Семантический слой готов: "
        f"датасет '{result['dataset_name']}' (id={result['dataset_id']}), "
        f"дашборд slug='{result['dashboard_slug']}' (id={result['dashboard_id']}).",
        fg="green",
    )
