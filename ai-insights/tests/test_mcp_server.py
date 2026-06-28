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
