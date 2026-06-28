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
"""Unit-тесты чистых помощников семантического слоя (без БД).

Полный ``seed_semantic_layer`` требует поднятой аналитической БД и проверяется
интеграционно/вручную; здесь — детерминизм демо-данных, корректность SQL витрины
и сборка layout дашборда.
"""
from types import SimpleNamespace

from superset.ai_insights import semantic


def test_profit_sql_references_sources_and_columns() -> None:
    sql = semantic._PROFIT_SQL
    assert semantic.INCOME_TABLE in sql
    assert semantic.EXPENSES_TABLE in sql
    assert semantic.CLIENTS_TABLE in sql
    # вычисляемые бизнес-колонки
    assert "profit" in sql
    assert "paying_clients" in sql
    assert "COUNT(DISTINCT client_id)" in sql


def test_demo_frames_are_deterministic_and_shaped() -> None:
    income1, expenses1, clients1 = semantic._demo_frames()
    income2, expenses2, clients2 = semantic._demo_frames()

    # детерминизм (фикс. seed)
    assert income1.equals(income2)
    assert expenses1.equals(expenses2)
    assert clients1.equals(clients2)

    # форма источников
    assert list(income1.columns) == ["date", "amount"]
    assert len(income1) == semantic._MONTHS
    assert len(expenses1) == semantic._MONTHS
    assert list(clients1.columns) == ["date", "client_id", "is_paying"]
    # прибыль положительна на демо-данных (расходы < дохода)
    assert (income1["amount"].values > expenses1["amount"].values).all()


def test_build_position_one_row_with_chart_per_slice() -> None:
    slices = [
        SimpleNamespace(id=11, slice_name="Прибыль по месяцам"),
        SimpleNamespace(id=12, slice_name="Платящие клиенты по месяцам"),
        SimpleNamespace(id=13, slice_name="Итоговая прибыль"),
    ]
    pos = semantic._build_position(slices)

    # каркас layout
    assert pos["DASHBOARD_VERSION_KEY"] == "v2"
    assert pos["ROOT_ID"]["children"] == ["GRID_ID"]
    assert pos["HEADER_ID"]["meta"]["text"] == semantic.PROFIT_DASHBOARD_TITLE

    # ровно один CHART на каждый слайс, все в одном ряду
    chart_nodes = [v for v in pos.values() if isinstance(v, dict) and v.get("type") == "CHART"]
    assert len(chart_nodes) == len(slices)
    row = next(v for v in pos.values() if isinstance(v, dict) and v.get("type") == "ROW")
    assert len(row["children"]) == len(slices)

    # chartId проставлен из slc.id, ширины в пределах сетки (12 колонок)
    chart_ids = {node["meta"]["chartId"] for node in chart_nodes}
    assert chart_ids == {11, 12, 13}
    for node in chart_nodes:
        assert 2 <= node["meta"]["width"] <= 12


def test_build_position_handles_empty_slices() -> None:
    pos = semantic._build_position([])
    row = next(v for v in pos.values() if isinstance(v, dict) and v.get("type") == "ROW")
    assert row["children"] == []
