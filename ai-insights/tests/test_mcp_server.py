"""Тесты построения query_context из form_data (robust get_chart_data)."""
import mcp_server


def test_query_context_from_form_data_topn():
    # таблица топ-N: groupby + метрика + сортировка desc + лимит
    chart = {
        "datasource_id": 3,
        "datasource_type": "table",
        "params": '{"groupby": ["name"], "metrics": ["sum__num"], '
        '"row_limit": 5, "order_desc": true}',
    }
    qc = mcp_server._query_context_from_form_data(chart)
    assert qc["datasource"] == {"id": 3, "type": "table"}
    query = qc["queries"][0]
    assert query["columns"] == ["name"]
    assert query["metrics"] == ["sum__num"]
    assert query["row_limit"] == 5
    assert query["orderby"] == [["sum__num", False]]  # desc


def test_query_context_caps_row_limit():
    chart = {
        "datasource_id": 1,
        "params": '{"all_columns": ["a"], "row_limit": 100000}',
    }
    qc = mcp_server._query_context_from_form_data(chart)
    assert qc["queries"][0]["row_limit"] == mcp_server.MAX_DATA_ROWS


def test_query_context_world_map_uses_entity_dimension():
    # world_map не имеет groupby — разрез берём из entity (страна), иначе агрегат
    # без разбивки по странам (08-..., D6)
    chart = {
        "datasource_id": 5,
        "params": '{"viz_type": "world_map", "entity": "country", '
        '"metric": "count", "row_limit": 100}',
    }
    qc = mcp_server._query_context_from_form_data(chart)
    assert qc["queries"][0]["columns"] == ["country"]
    assert qc["queries"][0]["metrics"] == ["count"]


def test_query_context_heatmap_uses_xy_dimensions():
    # heatmap: разрезы — all_columns_x и all_columns_y (страна × стадия)
    chart = {
        "datasource_id": 5,
        "params": '{"viz_type": "heatmap", "all_columns_x": "country", '
        '"all_columns_y": "stage", "metric": "count"}',
    }
    qc = mcp_server._query_context_from_form_data(chart)
    assert qc["queries"][0]["columns"] == ["country", "stage"]
    assert qc["queries"][0]["metrics"] == ["count"]


def test_query_context_resolves_datasource_from_form_data():
    # в детали графика нет datasource_id — берём из form_data "<id>__<type>"
    # (иначе карты/тепловые не строили запрос → «нет данных»)
    chart = {
        "params": '{"datasource": "20__table", "groupby": ["country"], '
        '"metrics": ["count"]}',
    }
    qc = mcp_server._query_context_from_form_data(chart)
    assert qc["datasource"] == {"id": 20, "type": "table"}
    assert qc["queries"][0]["columns"] == ["country"]


def test_query_context_none_when_no_dimensions_or_metrics():
    assert mcp_server._query_context_from_form_data(
        {"datasource_id": 3, "params": "{}"}
    ) is None


def test_query_context_none_without_datasource():
    assert mcp_server._query_context_from_form_data(
        {"params": '{"groupby": ["name"]}'}
    ) is None


def test_query_context_skips_orderby_for_adhoc_metric():
    # adhoc-метрика (dict) не должна попадать в orderby (иначе /chart/data → 400)
    chart = {
        "datasource_id": 1,
        "params": '{"groupby": ["name"], "metrics": [{"label": "x"}]}',
    }
    qc = mcp_server._query_context_from_form_data(chart)
    assert qc["queries"][0]["orderby"] == []
    assert qc["queries"][0]["metrics"] == [{"label": "x"}]


def test_get_chart_data_falls_back_when_query_rejected(monkeypatch):
    # если построенный query_context отклонён — отдаём описание, а не падаем
    chart = {
        "params": '{"groupby": ["name"], "metrics": ["sum__num"]}',
        "datasource_id": 3,
        "slice_name": "Имена",
        "viz_type": "table",
    }
    monkeypatch.setattr(mcp_server, "_get", lambda path: {"result": chart})

    def _boom(_qc):
        raise RuntimeError("400 from /chart/data")

    monkeypatch.setattr(mcp_server, "_run_query_context", _boom)
    out = mcp_server.get_chart_data(189)
    assert out.get("no_query_context") is True
    assert out["chart_id"] == 189
    assert out["slice_name"] == "Имена"
    # конфиг-фолбэк несёт явный сигнал «нет данных» (D6): модель не должна выдумывать
    assert "НЕ придумывай" in out["note"]


def test_get_chart_data_skips_query_when_columns_missing(monkeypatch):
    # разрез графика не зарегистрирован в датасете → не шлём заведомо проигрышный
    # запрос (Superset вернул бы "Columns missing" и уронил async-задачу)
    chart = {
        "params": '{"datasource": "20__table", "groupby": ["country_name"], '
        '"metrics": ["count"]}',
        "slice_name": "Карта",
    }

    def fake_get(path):
        if path.startswith("/api/v1/dataset/"):
            return {"result": {"columns": [{"column_name": "other_col"}]}}
        return {"result": chart}

    monkeypatch.setattr(mcp_server, "_get", fake_get)
    called = {"run": False}

    def fake_run(_qc):
        called["run"] = True
        return {"result": [{"data": [{"x": 1}]}]}

    monkeypatch.setattr(mcp_server, "_run_query_context", fake_run)
    out = mcp_server.get_chart_data(46)
    assert called["run"] is False  # запрос НЕ ушёл
    assert out["no_query_context"] is True
    assert "НЕ придумывай" in out["note"]


def test_get_chart_data_runs_query_with_sql_expression_axis(monkeypatch):
    # ось времени приходит adhoc-словарём с SQL-выражением: это не имя колонки
    # датасета, сверять его со списком колонок нельзя — запрос обязан уйти
    chart = {
        "params": '{"datasource": "20__table", "viz_type": "line", '
        '"x_axis": "DATE_TRUNC(\'month\', ts)", "metrics": ["count"]}'
    }

    def fake_get(path):
        if path.startswith("/api/v1/dataset/"):
            return {"result": {"columns": [{"column_name": "ts"}]}}
        return {"result": chart}

    monkeypatch.setattr(mcp_server, "_get", fake_get)
    monkeypatch.setattr(
        mcp_server,
        "_run_query_context",
        lambda _qc: {"result": [{"data": [{"count": 7}]}]},
    )
    out = mcp_server.get_chart_data(46)
    assert out["result"][0]["data"][0]["count"] == 7


def test_get_chart_data_runs_query_when_columns_present(monkeypatch):
    # колонка есть в датасете → запрос уходит и возвращает строки
    chart = {
        "params": '{"datasource": "20__table", "groupby": ["country_name"], '
        '"metrics": ["count"]}'
    }

    def fake_get(path):
        if path.startswith("/api/v1/dataset/"):
            return {"result": {"columns": [{"column_name": "country_name"}]}}
        return {"result": chart}

    monkeypatch.setattr(mcp_server, "_get", fake_get)
    monkeypatch.setattr(
        mcp_server,
        "_run_query_context",
        lambda _qc: {"result": [{"data": [{"country_name": "RU", "count": 3}]}]},
    )
    out = mcp_server.get_chart_data(46)
    assert out["result"][0]["data"][0]["country_name"] == "RU"


def test_run_query_context_returns_sync_result(monkeypatch):
    monkeypatch.setattr(
        mcp_server, "_post", lambda path, body: {"result": [{"data": [{"a": 1}]}]}
    )
    out = mcp_server._run_query_context({"queries": [{}], "datasource": {"id": 1}})
    assert out["result"][0]["data"] == [{"a": 1}]


def test_run_query_context_retries_until_cached(monkeypatch):
    # 202 (async) → повторный POST возвращает кэшированные данные (GLOBAL_ASYNC_QUERIES)
    monkeypatch.setattr(mcp_server, "ASYNC_POLL_DELAY", 0)
    calls = {"n": 0}

    def fake_post(path, body):
        calls["n"] += 1
        if calls["n"] == 1:
            return {"status": "running", "result_url": None, "channel_id": "c"}
        return {"result": [{"data": [{"a": 2}]}]}

    monkeypatch.setattr(mcp_server, "_post", fake_post)
    out = mcp_server._run_query_context({"queries": [{}], "datasource": {"id": 1}})
    assert out["result"][0]["data"] == [{"a": 2}]
    assert calls["n"] >= 2  # был хотя бы один повтор


def test_run_query_context_async_gives_up_gracefully(monkeypatch):
    # данные так и не закэшировались → отдаём как есть (выше пометится no_data)
    monkeypatch.setattr(mcp_server, "ASYNC_POLL_DELAY", 0)
    monkeypatch.setattr(mcp_server, "ASYNC_POLL_ATTEMPTS", 3)
    monkeypatch.setattr(mcp_server, "_post", lambda path, body: {"status": "running"})
    out = mcp_server._run_query_context({"queries": [{}], "datasource": {"id": 1}})
    assert "result" not in out


# --- сигнал «нет фактических данных» против галлюцинаций (08-..., D6) ------


def test_has_rows_detects_data():
    assert mcp_server._has_rows({"result": [{"data": [{"a": 1}]}]}) is True
    assert mcp_server._has_rows({"result": [{"data": []}]}) is False
    assert mcp_server._has_rows({}) is False
    assert mcp_server._has_rows("не словарь") is False


def test_annotate_if_empty_flags_no_data():
    flagged = mcp_server._annotate_if_empty({"result": [{"data": []}]})
    assert flagged["no_data"] is True
    assert "НЕ придумывай" in flagged["note"]
    # есть строки — пометки нет, данные не трогаем
    full = mcp_server._annotate_if_empty({"result": [{"data": [{"a": 1}]}]})
    assert "no_data" not in full and "note" not in full


def test_get_chart_data_empty_query_result_flags_no_data(monkeypatch):
    # query_context выполнился, но строк нет → явный no_data, а не «тихая пустота»
    chart = {"query_context": '{"queries": [{}]}', "slice_name": "Имена"}
    monkeypatch.setattr(mcp_server, "_get", lambda path: {"result": chart})
    monkeypatch.setattr(
        mcp_server, "_run_query_context", lambda qc: {"result": [{"data": []}]}
    )
    out = mcp_server.get_chart_data(189)
    assert out["no_data"] is True
    assert "НЕ придумывай" in out["note"]


# --- декларативный билдер: ось времени и viz-специфичные ключи -------------

import json  # noqa: E402 — блок фикстур viz-типов ниже

import mcp_server as m  # noqa: E402

from core import time_values  # noqa: E402


def _fd(**kw):
    base = {"datasource": "20__table", "viz_type": "table"}
    base.update(kw)
    return base


def _chart(fd):
    return {"params": json.dumps(fd), "datasource_id": 20, "datasource_type": "table"}


def test_builder_legacy_line_gets_time_axis():
    fd = _fd(viz_type="line", granularity_sqla="date", time_grain_sqla="P1M",
             metrics=["sum__profit"], groupby=[])
    qc = m._query_context_from_form_data(_chart(fd))
    cols = qc["queries"][0]["columns"]
    assert any(
        isinstance(c, dict) and c.get("columnType") == "BASE_AXIS"
        and c.get("sqlExpression") == "date" and c.get("timeGrain") == "P1M"
        for c in cols
    )


def test_builder_echarts_x_axis():
    fd = _fd(viz_type="echarts_timeseries_line", x_axis="ds", time_grain_sqla="P1W",
             metrics=["count"], groupby=["country"])
    qc = m._query_context_from_form_data(_chart(fd))
    cols = qc["queries"][0]["columns"]
    assert "country" in cols
    assert any(isinstance(c, dict) and c.get("sqlExpression") == "ds" for c in cols)


def test_builder_pivot_uses_rows_and_columns():
    fd = _fd(viz_type="pivot_table_v2", groupbyRows=["region"],
             groupbyColumns=["year"], metrics=["count"])
    qc = m._query_context_from_form_data(_chart(fd))
    assert set(qc["queries"][0]["columns"]) >= {"region", "year"}


def test_builder_custom_pivot_same_keys():
    fd = _fd(viz_type="custom_pivot_table", groupbyRows=["fact"],
             groupbyColumns=["period"], metrics=["val"])
    qc = m._query_context_from_form_data(_chart(fd))
    assert set(qc["queries"][0]["columns"]) >= {"fact", "period"}


def test_builder_graph_source_target():
    fd = _fd(viz_type="graph_chart", source="src", target="dst", metric="cnt")
    qc = m._query_context_from_form_data(_chart(fd))
    assert set(qc["queries"][0]["columns"]) >= {"src", "dst"}


def test_builder_bubble_measures():
    fd = _fd(viz_type="bubble", entity="country", series="region",
             x={"label": "x_m"}, y={"label": "y_m"}, size={"label": "s_m"})
    qc = m._query_context_from_form_data(_chart(fd))
    assert len(qc["queries"][0]["metrics"]) == 3
    assert "country" in qc["queries"][0]["columns"]


def test_builder_mixed_second_query():
    fd = _fd(viz_type="mixed_timeseries", x_axis="ds", metrics=["m1"], groupby=["g1"],
             metrics_b=["m2"], groupby_b=["g2"])
    qc = m._query_context_from_form_data(_chart(fd))
    assert len(qc["queries"]) == 2
    assert "g2" in qc["queries"][1]["columns"]


def test_builder_bar_custom_stack_time_axis():
    fd = _fd(viz_type="bar-custom-stack", x_axis="period", time_grain_sqla="P1W",
             metrics=["value"], groupby=["market"])
    qc = m._query_context_from_form_data(_chart(fd))
    assert "market" in qc["queries"][0]["columns"]
    assert any(isinstance(c, dict) and c.get("sqlExpression") == "period"
               for c in qc["queries"][0]["columns"])


def test_builder_time_range_and_simple_filters_pass_through():
    fd = _fd(viz_type="table", groupby=["name"], metrics=["count"],
             time_range="Last year",
             adhoc_filters=[{"expressionType": "SIMPLE", "clause": "WHERE",
                             "subject": "state", "operator": "==",
                             "comparator": "CA"}])
    qc = m._query_context_from_form_data(_chart(fd))
    q = qc["queries"][0]
    assert q["time_range"] == "Last year"
    assert q["filters"] == [{"col": "state", "op": "==", "val": "CA"}]


# --- временные колонки: epoch-миллисекунды -> ISO-строка -------------------


def test_iso_time_columns_converts_named_time_column():
    # 1704067200000 = 2024-01-01 UTC
    data = time_values.isoformat_time_columns(
        {"result": [{"data": [{"__timestamp": 1704067200000, "sum__profit": 10}]}]},
        time_values.TIME_COLUMN_NAMES,
    )
    row = data["result"][0]["data"][0]
    assert row["__timestamp"] == "2024-01-01"
    assert row["sum__profit"] == 10  # метрика того же типа не тронута


def test_iso_time_columns_converts_time_axis_label():
    # колонка оси времени называется как угодно — узнаём её по BASE_AXIS
    data = time_values.isoformat_time_columns(
        {"result": [{"data": [{"period": 1709251200000}]}]}, {"period"}
    )
    assert data["result"][0]["data"][0]["period"] == "2024-03-01"


def test_iso_time_columns_leaves_non_epoch_values():
    data = time_values.isoformat_time_columns(
        {"result": [{"data": [{"date": "2024-01-01", "ds": None, "dttm": 42}]}]},
        time_values.TIME_COLUMN_NAMES,
    )
    row = data["result"][0]["data"][0]
    assert row["date"] == "2024-01-01"  # уже строка
    assert row["ds"] is None
    assert row["dttm"] == 42  # слишком мало для epoch-ms — не дата


def test_iso_time_columns_keeps_time_of_day():
    # ряд PT1H: сутки из 24 значений обязаны остаться различимыми
    day_start = 1704067200000
    rows = [{"__timestamp": day_start + hour * 3600_000} for hour in range(24)]
    data = time_values.isoformat_time_columns(
        {"result": [{"data": rows}]}, time_values.TIME_COLUMN_NAMES
    )
    stamps = [row["__timestamp"] for row in data["result"][0]["data"]]
    assert len(set(stamps)) == 24
    assert stamps[0] == "2024-01-01"  # полночь — дата без времени
    assert stamps[13] == "2024-01-01 13:00"


def test_time_axis_labels_from_query_context():
    qc = {
        "queries": [
            {
                "columns": [
                    {"columnType": "BASE_AXIS", "label": "period",
                     "sqlExpression": "period"},
                    "market",
                ]
            }
        ]
    }
    assert time_values.time_axis_labels(qc) == {"period"}


def test_run_query_context_isoformats_time_axis(monkeypatch):
    monkeypatch.setattr(
        m, "_post",
        lambda path, body: {"result": [{"data": [{"date": 1704067200000, "v": 1}]}]},
    )
    qc = {
        "datasource": {"id": 1},
        "queries": [{"columns": [{"columnType": "BASE_AXIS", "label": "date",
                                  "sqlExpression": "date"}]}],
    }
    out = m._run_query_context(qc)
    assert out["result"][0]["data"][0]["date"] == "2024-01-01"


def test_builder_time_axis_without_grain_stays_recognizable():
    # без time_grain_sqla ось всё равно помечается BASE_AXIS — иначе её значения
    # не опознаются как время в строках ответа
    fd = _fd(viz_type="line", granularity_sqla="period", metrics=["count"])
    qc = m._query_context_from_form_data(_chart(fd))
    assert time_values.time_axis_labels(qc) == {"period"}


def test_query_dataset_isoformats_only_dttm_columns(monkeypatch):
    monkeypatch.setattr(
        m, "_get",
        lambda path: {
            "result": {
                "columns": [
                    {"column_name": "date", "is_dttm": False},
                    {"column_name": "started_at", "is_dttm": True},
                ]
            }
        },
    )
    monkeypatch.setattr(
        m, "_post",
        lambda path, body: {
            "result": [{"data": [{"date": 1704067200000, "started_at": 1704067200000}]}]
        },
    )
    row = m.query_dataset(3)["result"][0]["data"][0]
    assert row["date"] == 1704067200000  # не время по схеме — большое целое как есть
    assert row["started_at"] == "2024-01-01"


def test_query_dataset_waits_for_async_result(monkeypatch):
    # GLOBAL_ASYNC_QUERIES: первый POST отдаёт 202 без result — без опроса датасет
    # со строками выглядел бы пустым (no_data)
    monkeypatch.setattr(m, "ASYNC_POLL_DELAY", 0)
    monkeypatch.setattr(
        m, "_get",
        lambda path: {"result": {"columns": [{"column_name": "amount"}]}},
    )
    calls = {"n": 0}

    def fake_post(path, body):
        calls["n"] += 1
        if calls["n"] == 1:
            return {"status": "running", "channel_id": "c", "job_id": "j"}
        return {"result": [{"data": [{"amount": 5}]}]}

    monkeypatch.setattr(m, "_post", fake_post)
    out = m.query_dataset(32, 5)
    assert out["result"][0]["data"] == [{"amount": 5}]
    assert "no_data" not in out


def test_get_chart_data_marks_saved_coverage(monkeypatch):
    # ответ по сохранённой конфигурации обязан оговаривать, что фильтры не учтены
    chart = {
        "params": '{"datasource": "20__table", "groupby": ["country_name"], '
        '"metrics": ["count"]}'
    }

    def fake_get(path):
        if path.startswith("/api/v1/dataset/"):
            return {"result": {"columns": [{"column_name": "country_name"}]}}
        return {"result": chart}

    monkeypatch.setattr(m, "_get", fake_get)
    monkeypatch.setattr(
        m, "_run_query_context",
        lambda _qc: {"result": [{"data": [{"country_name": "RU", "count": 3}]}]},
    )
    out = m.get_chart_data(46)
    assert "без учёта" in out["coverage_note"].lower()
