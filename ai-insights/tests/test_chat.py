"""Тесты чат-агента (features/chat.py): помощники, smalltalk и полный data-путь."""
import asyncio
import json
import logging
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import agent
import agent.loop
import core.llm as llm
import features.chat as chat
from conftest import AsyncCM, AsyncStream, delta


def _completion(content, tool_calls=None):
    return SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content=content, tool_calls=tool_calls))]
    )


def _tool_result(text):
    return SimpleNamespace(content=[SimpleNamespace(text=text)])


# --- чистые помощники -----------------------------------------------------


def test_parse_synth_extracts_reply_and_ignores_model_references():
    out = chat._parse_synth(
        '{"reply": "ок", "references": [{"type": "dashboard", "slug": "vaccine-candidates"}]}'
    )
    assert out["reply"] == "ок"
    # ссылки модели игнорируются (её slug бывает выдуман → 404)
    assert "references" not in out


def test_parse_synth_non_json_falls_back_to_text():
    assert chat._parse_synth("просто текст") == {"reply": "просто текст"}


def test_history_messages_trims_and_filters(monkeypatch):
    monkeypatch.setattr(chat, "HISTORY_DEPTH", 2)
    hist = [
        {"role": "user", "content": "1"},
        {"role": "system", "content": "x"},  # отфильтруется
        {"role": "assistant", "content": "2"},
        {"role": "user", "content": "3"},
    ]
    out = chat._history_messages(hist)
    assert out == [{"role": "assistant", "content": "2"}, {"role": "user", "content": "3"}]


def test_candidates_summary_formats_lines():
    text = chat._candidates_summary(
        [{"type": "dashboard", "id": 5, "title": "Прибыль", "slug": "profit"}]
    )
    assert "[dashboard]" in text and "Прибыль" in text and "slug=profit" in text


def test_insights_summary_formats_and_handles_empty():
    assert chat._insights_summary(None) == ""
    assert chat._insights_summary([]) == ""
    text = chat._insights_summary(
        [{"chart_id": 7, "text": "Выручка выросла на 8%"}, {"text": ""}, "просто факт"]
    )
    assert "график 7: Выручка выросла на 8%" in text
    assert "просто факт" in text


def test_suggest_parses_and_caps(monkeypatch):
    client = MagicMock()
    client.chat.completions.create = AsyncMock(
        return_value=_completion('{"suggestions": ["a", "b", "c", "d", "e"]}')
    )
    out = asyncio.run(chat._suggest(client, "вопрос", "ответ", []))
    assert out == ["a", "b", "c", "d"]  # максимум 4


def test_suggest_returns_empty_on_error():
    client = MagicMock()
    client.chat.completions.create = AsyncMock(side_effect=RuntimeError("boom"))
    assert asyncio.run(chat._suggest(client, "q", "a", [])) == []


# --- быстрый путь smalltalk (без MCP) -------------------------------------


def test_chat_agent_smalltalk_shortcuts_tools(monkeypatch):
    triage = SimpleNamespace(
        choices=[
            SimpleNamespace(
                message=SimpleNamespace(
                    content='{"intent": "smalltalk", "refined_query": ""}'
                )
            )
        ]
    )
    smalltalk = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content="Привет! Чем помочь?"))]
    )
    suggest = _completion('{"suggestions": ["Показать топ-5"]}')
    client = MagicMock()
    client.chat.completions.create = AsyncMock(side_effect=[triage, smalltalk, suggest])
    monkeypatch.setattr(llm, "get_client", lambda: client)

    result = asyncio.run(chat.chat_agent("привет", dashboard_id=1, history=[]))

    assert result["intent"] == "smalltalk"
    assert result["reply"] == "Привет! Чем помочь?"
    assert result["references"] == []
    assert result["suggestions"] == ["Показать топ-5"]
    assert result["cached"] is False
    # повторный вызов берётся из кеша, без новых обращений к модели
    cached = asyncio.run(chat.chat_agent("привет", dashboard_id=1, history=[]))
    assert cached["cached"] is True
    # триаж + smalltalk + подсказки = 3 вызова (повтор — из кеша)
    assert client.chat.completions.create.await_count == 3


def test_looks_substantive():
    assert chat._looks_substantive("какое самое популярное имя") is True
    assert chat._looks_substantive("сколько кандидатов в Phase III") is True
    assert chat._looks_substantive("привет") is False
    assert chat._looks_substantive("спасибо большое") is False
    assert chat._looks_substantive("кто ты такой") is False
    assert chat._looks_substantive("") is False


def test_chat_agent_overrides_false_smalltalk_on_open_dashboard(monkeypatch):
    # триаж ошибочно сказал smalltalk, но открыт дашборд и вопрос содержательный →
    # идём по data-пути (а не отвечаем болтовнёй), intent переопределён
    triage = _completion('{"intent": "smalltalk", "refined_query": ""}')
    plan = _completion('{"steps": []}')
    synth = _completion('{"reply": "Michael и Jennifer", "references": []}')
    suggest = _completion('{"suggestions": []}')
    client = MagicMock()
    client.chat.completions.create = AsyncMock(side_effect=[triage, plan, synth, suggest])
    monkeypatch.setattr(llm, "get_client", lambda: client)

    session = MagicMock()
    session.initialize = AsyncMock()
    session.list_tools = AsyncMock(return_value=SimpleNamespace(tools=[]))
    session.call_tool = AsyncMock(side_effect=[_tool_result("[]"), _tool_result("[]")])
    monkeypatch.setattr(chat, "stdio_client", lambda params: AsyncCM(("r", "w")))
    monkeypatch.setattr(chat, "ClientSession", lambda r, w: AsyncCM(session))

    async def _fake_rerank(c, query, candidates, top_k=6):
        return candidates

    monkeypatch.setattr(chat.retrieval, "rerank", _fake_rerank)

    result = asyncio.run(
        chat.chat_agent("какое самое популярное имя", dashboard_id=1, history=[])
    )
    assert result["intent"] == "dashboard_question"  # smalltalk переопределён
    assert result["reply"] == "Michael и Jennifer"


def test_chat_agent_does_not_cache_when_history_present(monkeypatch):
    triage = SimpleNamespace(
        choices=[
            SimpleNamespace(
                message=SimpleNamespace(content='{"intent": "smalltalk", "refined_query": ""}')
            )
        ]
    )
    smalltalk = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content="ага"))]
    )
    suggest = _completion('{"suggestions": []}')
    client = MagicMock()
    client.chat.completions.create = AsyncMock(side_effect=[triage, smalltalk, suggest])
    monkeypatch.setattr(llm, "get_client", lambda: client)

    history = [{"role": "user", "content": "раньше"}]
    result = asyncio.run(chat.chat_agent("и что", dashboard_id=1, history=history))
    assert result["cached"] is False
    assert chat._chat_cache.get(chat.normalize_question("и что", 1)) is None


def test_chat_agent_does_not_read_cache_when_history_present(monkeypatch):
    """Follow-up не должен получать закешированный ответ на тот же вопрос без истории."""
    chat._chat_cache.set(
        chat.normalize_question("привет", 1),
        {"reply": "ответ без истории", "references": [], "intent": "smalltalk"},
    )
    client = MagicMock()
    client.chat.completions.create = AsyncMock(
        side_effect=[
            _completion('{"intent": "smalltalk", "refined_query": ""}'),
            _completion("ответ с учётом истории"),
            _completion('{"suggestions": []}'),
        ]
    )
    monkeypatch.setattr(llm, "get_client", lambda: client)

    result = asyncio.run(
        chat.chat_agent(
            "привет", dashboard_id=1, history=[{"role": "user", "content": "раньше"}]
        )
    )
    assert result["cached"] is False
    assert result["reply"] == "ответ с учётом истории"


# --- data-path: компоненты конвейера --------------------------------------


def test_gather_candidates_merges_and_tags():
    datasets = _tool_result('[{"id": 1, "name": "Прибыль"}]')
    dashboards = _tool_result('[{"id": 7, "title": "Прибыль", "slug": "profit"}]')
    session = MagicMock()
    session.call_tool = AsyncMock(side_effect=[datasets, dashboards])

    cands = asyncio.run(chat._gather_candidates(session))

    assert {c["type"] for c in cands} == {"dataset", "dashboard"}
    assert next(c for c in cands if c["type"] == "dashboard")["slug"] == "profit"


def test_gather_candidates_skips_failing_tool():
    ok = _tool_result('[{"id": 7, "slug": "profit"}]')
    session = MagicMock()
    session.call_tool = AsyncMock(side_effect=[RuntimeError("boom"), ok])

    cands = asyncio.run(chat._gather_candidates(session))

    assert len(cands) == 1 and cands[0]["type"] == "dashboard"


def test_plan_parses_steps():
    client = MagicMock()
    client.chat.completions.create = AsyncMock(
        return_value=_completion('{"steps": [{"action": "get_dataset", "target": "1"}]}')
    )
    plan = asyncio.run(chat._plan(client, "где прибыль", [{"type": "dataset", "id": 1}]))
    assert plan["steps"][0]["action"] == "get_dataset"


def test_plan_fallback_on_bad_json():
    client = MagicMock()
    client.chat.completions.create = AsyncMock(return_value=_completion("not json"))
    assert asyncio.run(chat._plan(client, "q", [])) == {"steps": []}


def test_execute_and_synthesize_uses_candidate_url_not_model_slug():
    # модель в JSON отдаёт выдуманный slug — он должен игнорироваться;
    # ссылка строится по реальному кандидату (его API-url)
    client = MagicMock()
    client.chat.completions.create = AsyncMock(
        return_value=_completion(
            '{"reply": "смотрите дашборд Прибыль", '
            '"references": [{"type": "dashboard", "slug": "vaccine-candidates"}]}'
        )
    )
    candidates = [
        {
            "type": "dashboard",
            "id": 7,
            "title": "Прибыль",
            "slug": "profit",
            "url": "/superset/dashboard/profit/",
        }
    ]
    out = asyncio.run(
        chat._execute_and_synthesize(
            client, MagicMock(), [], "где прибыль", [], {"steps": []}, candidates, 1
        )
    )
    assert out["reply"] == "смотрите дашборд Прибыль"
    assert out["references"][0]["url"] == "/superset/dashboard/profit/"
    assert all("vaccine" not in r.get("url", "") for r in out["references"])


def test_match_references_falls_back_to_id_url():
    # без url из API ссылка строится по ID (всегда резолвится), а не по slug
    refs = chat._match_references(
        "см. дашборд Прибыль", [{"type": "dashboard", "id": 42, "title": "Прибыль"}]
    )
    assert refs[0]["url"] == "/superset/dashboard/42/"


def test_match_references_skips_current_dashboard():
    candidates = [{"type": "dashboard", "id": 10, "title": "COVID Vaccine Dashboard"}]
    refs = chat._match_references("см. COVID Vaccine Dashboard", candidates, 10)
    assert refs == []


def test_match_references_skips_current_dashboard_when_id_is_string():
    candidates = [{"type": "dashboard", "id": 10, "title": "COVID Vaccine Dashboard"}]
    assert chat._match_references("см. COVID Vaccine Dashboard", candidates, "10") == []


def test_match_references_keeps_other_dashboard():
    candidates = [{"type": "dashboard", "id": 7, "title": "Прибыль"}]
    refs = chat._match_references("см. дашборд Прибыль", candidates, 10)
    assert refs[0]["url"] == "/superset/dashboard/7/"


def test_execute_and_synthesize_drops_reference_to_current_dashboard():
    client = MagicMock()
    client.chat.completions.create = AsyncMock(
        return_value=_completion('{"reply": "смотрите дашборд Прибыль", "references": []}')
    )
    candidates = [
        {
            "type": "dashboard",
            "id": 7,
            "title": "Прибыль",
            "slug": "profit",
            "url": "/superset/dashboard/profit/",
        }
    ]
    out = asyncio.run(
        chat._execute_and_synthesize(
            client, MagicMock(), [], "где прибыль", [], {"steps": []}, candidates, 7
        )
    )
    assert out["references"] == []


def test_match_chart_references_by_name():
    charts = [{"id": 189, "name": "Popular Boy Names", "viz_type": "table"}]
    refs = chat._match_chart_references("Топ: см. Popular Boy Names", charts)
    assert refs == [{"type": "chart", "chart_id": 189, "title": "Popular Boy Names"}]


def test_match_chart_references_skips_unmentioned():
    charts = [{"id": 1, "name": "Imena", "viz_type": "table"}]
    assert chat._match_chart_references("ничего про график", charts) == []


def test_linkify_chart_mentions_wraps_inline_links():
    charts = [{"id": 189, "name": "Popular Boy Names", "viz_type": "table"}]
    out = chat._linkify_chart_mentions("Топ: см. Popular Boy Names (таблица)", charts)
    assert out == "Топ: см. [Popular Boy Names](#chart-189) (таблица)"


def test_linkify_chart_mentions_handles_duplicate_names_in_order():
    # одноимённые графики (разный viz_type) разводятся по ПОРЯДКУ упоминания
    charts = [
        {"id": 10, "name": "Vaccine per Phase", "viz_type": "dist_bar"},
        {"id": 12, "name": "Vaccine per Phase", "viz_type": "pie"},
    ]
    out = chat._linkify_chart_mentions(
        "1. Vaccine per Phase (гистограмма); 2. Vaccine per Phase (круговая)", charts
    )
    assert "[Vaccine per Phase](#chart-10)" in out
    assert "[Vaccine per Phase](#chart-12)" in out


def test_linkify_chart_mentions_longest_name_wins_over_substring():
    # «… per Country» не должен сработать ВНУТРИ «… per Country & Stage»
    charts = [
        {"id": 11, "name": "Cand per Country & Stage", "viz_type": "heatmap"},
        {"id": 14, "name": "Cand per Country", "viz_type": "world_map"},
    ]
    out = chat._linkify_chart_mentions(
        "A: Cand per Country & Stage; B: Cand per Country", charts
    )
    assert "[Cand per Country & Stage](#chart-11)" in out
    assert "[Cand per Country](#chart-14)" in out
    assert "[Cand per Country](#chart-11)" not in out


def test_linkify_chart_mentions_does_not_nest_existing_links():
    # модель могла сымитировать [name](#chart-N) из истории — не вкладываем ссылку
    # в ссылку, а пере-проставляем корректный id
    charts = [{"id": 7, "name": "Profit", "viz_type": "table"}]
    out = chat._linkify_chart_mentions("см. [Profit](#chart-99) сейчас", charts)
    assert out == "см. [Profit](#chart-7) сейчас"
    assert "#chart-99" not in out
    assert "](#chart-7)](" not in out  # нет вложенности


def test_linkify_chart_mentions_noop_without_charts_or_mentions():
    assert chat._linkify_chart_mentions("любой текст", []) == "любой текст"
    charts = [{"id": 1, "name": "Imena", "viz_type": "table"}]
    assert chat._linkify_chart_mentions("ничего про график", charts) == (
        "ничего про график"
    )


def test_dashboard_overview_parses():
    session = MagicMock()
    session.call_tool = AsyncMock(
        return_value=_tool_result(
            '{"title": "Имена", "charts": [{"id": 5, "slice_name": "Топ", '
            '"viz_type": "table"}], "datasets": [{"id": 9, "name": "births"}]}'
        )
    )
    out = asyncio.run(chat._dashboard_overview(session, 1))
    assert out["title"] == "Имена"
    assert out["charts"] == [{"id": 5, "name": "Топ", "viz_type": "table"}]
    assert out["datasets"] == [{"id": 9, "name": "births"}]


def test_dashboard_overview_empty_without_dashboard_id():
    assert asyncio.run(chat._dashboard_overview(MagicMock(), None)) == {
        "title": None,
        "charts": [],
        "datasets": [],
    }


# --- детерминированный pre-fetch данных графиков (не полагаемся на модель) --


def test_extract_rows_picks_first_nonempty():
    assert chat._extract_rows(
        {"result": [{"data": []}, {"data": [{"a": 1}]}]}
    ) == [{"a": 1}]
    assert chat._extract_rows({"no_query_context": True}) == []
    assert chat._extract_rows("не словарь") == []


def test_prefetch_chart_data_injects_top_rows(monkeypatch):
    charts = [
        {"id": 1, "name": "Boy Name Cloud", "viz_type": "word_cloud"},
        {"id": 2, "name": "Girl Name Cloud", "viz_type": "word_cloud"},
    ]

    async def fake_rerank(client, query, cands, top_k=6):
        return cands[:top_k]

    monkeypatch.setattr(chat.retrieval, "rerank", fake_rerank)
    session = MagicMock()
    session.call_tool = AsyncMock(
        side_effect=[
            _tool_result('{"result": [{"data": [{"name": "Michael", "sum__num": 9}]}]}'),
            _tool_result('{"result": [{"data": [{"name": "Jennifer", "sum__num": 8}]}]}'),
        ]
    )
    out = asyncio.run(
        chat._prefetch_chart_data(session, MagicMock(), "популярное имя", charts)
    )
    assert "Michael" in out and "Jennifer" in out
    assert "Boy Name Cloud" in out and "получены заранее" in out


def test_prefetch_chart_data_empty_without_charts():
    assert asyncio.run(chat._prefetch_chart_data(MagicMock(), MagicMock(), "q", [])) == ""


def test_prefetch_chart_data_notes_no_data(monkeypatch):
    charts = [{"id": 5, "name": "Карта", "viz_type": "world_map"}]

    async def fake_rerank(client, query, cands, top_k=6):
        return cands

    monkeypatch.setattr(chat.retrieval, "rerank", fake_rerank)
    session = MagicMock()
    session.call_tool = AsyncMock(
        side_effect=[_tool_result('{"no_data": true, "note": "нет"}')]
    )
    out = asyncio.run(chat._prefetch_chart_data(session, MagicMock(), "q", charts))
    assert "данных нет" in out


def test_execute_and_synthesize_fallback_on_iteration_limit(monkeypatch):
    monkeypatch.setattr(agent.loop, "MAX_TOOL_ITERATIONS", 1)
    tool_call = SimpleNamespace(
        id="c", function=SimpleNamespace(name="get_dataset", arguments="{}")
    )
    client = MagicMock()
    client.chat.completions.create = AsyncMock(return_value=_completion(None, [tool_call]))
    session = MagicMock()
    session.call_tool = AsyncMock(return_value=_tool_result("{}"))
    tools = [{"type": "function", "function": {"name": "get_dataset"}}]

    out = asyncio.run(
        chat._execute_and_synthesize(client, session, tools, "q", [], {"steps": []}, [], None)
    )
    assert out["_no_cache"] is True
    assert "Не удалось" in out["reply"]


# --- надёжность: повтор перед фолбэком (док 08, D4) ------------------------


def test_execute_and_synthesize_retries_once_before_fallback(monkeypatch):
    # первый прогон tool-loop пуст (застой/лимит), второй — успешен: должен прийти
    # реальный ответ, без фолбэка
    calls = {"n": 0}

    async def fake_loop(*args, **kwargs):
        calls["n"] += 1
        return None if calls["n"] == 1 else '{"reply": "Готово", "references": []}'

    monkeypatch.setattr(chat.agent, "run_tool_loop", fake_loop)
    out = asyncio.run(
        chat._execute_and_synthesize(
            MagicMock(), MagicMock(), [], "q", [], {"steps": []}, [], None
        )
    )
    assert out["reply"] == "Готово"
    assert "_no_cache" not in out
    assert calls["n"] == 2  # ровно один повтор


def test_execute_and_synthesize_fallback_after_retry_exhausted(monkeypatch):
    # оба прогона пусты → фолбэк (не кешируется), повтор был ровно один
    calls = {"n": 0}

    async def fake_loop(*args, **kwargs):
        calls["n"] += 1
        return None

    monkeypatch.setattr(chat.agent, "run_tool_loop", fake_loop)
    out = asyncio.run(
        chat._execute_and_synthesize(
            MagicMock(), MagicMock(), [], "q", [], {"steps": []}, [], None
        )
    )
    assert out["_no_cache"] is True
    assert "Не удалось" in out["reply"]
    assert calls["n"] == 2  # попытка + один повтор


# --- корректность аналитики: правило нормировки в промптах (D1/D2/D3/D5) ---


def test_synth_prompts_wire_in_normalization_rule():
    from core.prompts import (
        CHAT_SYNTH_PROMPT,
        CHAT_SYNTH_STREAM_PROMPT,
        COMPARISON_NORMALIZATION_RULE,
    )

    # правило заземляет сравнения на доли внутри групп
    assert "долю ВНУТРИ каждой группы" in COMPARISON_NORMALIZATION_RULE
    assert "НИКОГДА не сравнивай абсолютные счётчики" in COMPARISON_NORMALIZATION_RULE
    # и оно вшито в ОБА синтез-промпта (REST и стрим)
    assert COMPARISON_NORMALIZATION_RULE in CHAT_SYNTH_PROMPT
    assert COMPARISON_NORMALIZATION_RULE in CHAT_SYNTH_STREAM_PROMPT


def test_synth_prompts_wire_in_grounding_rule():
    # против галлюцинаций имён/фактов из общих знаний (D6)
    from core.prompts import (
        CHAT_SYNTH_PROMPT,
        CHAT_SYNTH_STREAM_PROMPT,
        GROUNDING_NO_FABRICATION,
    )

    assert "НЕ опирайся на свои общие знания" in GROUNDING_NO_FABRICATION
    assert "ИСТОРИЧЕСКИЕ" in GROUNDING_NO_FABRICATION
    # сначала вызвать инструмент, и только потом говорить «нет данных» (не пасовать)
    assert "ОБЯЗАН сначала САМ вызвать get_chart_data" in GROUNDING_NO_FABRICATION
    assert "НИКОГДА не отсылай пользователя изучать график" in GROUNDING_NO_FABRICATION
    assert GROUNDING_NO_FABRICATION in CHAT_SYNTH_PROMPT
    assert GROUNDING_NO_FABRICATION in CHAT_SYNTH_STREAM_PROMPT


def test_synth_prompts_require_exact_chart_name():
    # модель не должна переводить/перефразировать название графика — иначе
    # _linkify_chart_mentions не найдёт совпадение и inline-ссылка не построится
    from core.prompts import CHAT_SYNTH_PROMPT, CHAT_SYNTH_STREAM_PROMPT

    for prompt in (CHAT_SYNTH_PROMPT, CHAT_SYNTH_STREAM_PROMPT):
        assert "ТОЧНЫМ названием" in prompt
        assert "НЕ переводи" in prompt


# --- data-path: полный конвейер chat_agent --------------------------------


def test_chat_agent_data_path_synthesizes_and_caches(monkeypatch):
    triage = _completion('{"intent": "data_question", "refined_query": "прибыль"}')
    plan = _completion('{"steps": []}')
    synth = _completion(
        '{"reply": "Смотрите дашборд Прибыль", "references": []}'
    )
    suggest = _completion('{"suggestions": ["Сравнить с прошлым месяцем"]}')
    client = MagicMock()
    client.chat.completions.create = AsyncMock(side_effect=[triage, plan, synth, suggest])
    monkeypatch.setattr(llm, "get_client", lambda: client)

    session = MagicMock()
    session.initialize = AsyncMock()
    session.list_tools = AsyncMock(return_value=SimpleNamespace(tools=[]))
    session.call_tool = AsyncMock(
        side_effect=[
            _tool_result("[]"),
            _tool_result(
                '[{"id": 7, "title": "Прибыль", "slug": "profit", '
                '"url": "/superset/dashboard/profit/"}]'
            ),
        ]
    )
    monkeypatch.setattr(chat, "stdio_client", lambda params: AsyncCM(("r", "w")))
    monkeypatch.setattr(chat, "ClientSession", lambda r, w: AsyncCM(session))

    async def _fake_rerank(c, query, candidates, top_k=6):
        return candidates

    monkeypatch.setattr(chat.retrieval, "rerank", _fake_rerank)

    result = asyncio.run(chat.chat_agent("где прибыль", dashboard_id=1, history=[]))
    assert result["intent"] == "data_question"
    assert result["reply"] == "Смотрите дашборд Прибыль"
    assert result["references"][0]["url"] == "/superset/dashboard/profit/"
    assert result["cached"] is False

    assert result["suggestions"] == ["Сравнить с прошлым месяцем"]

    cached = asyncio.run(chat.chat_agent("где прибыль", dashboard_id=1, history=[]))
    assert cached["cached"] is True
    # триаж + план + синтез + подсказки = 4 вызова (повтор — из кеша)
    assert client.chat.completions.create.await_count == 4


def test_chat_agent_data_path_fallback_is_not_cached(monkeypatch):
    monkeypatch.setattr(agent.loop, "MAX_TOOL_ITERATIONS", 1)
    triage = _completion('{"intent": "data_question", "refined_query": "x"}')
    plan = _completion('{"steps": []}')
    tool_call = SimpleNamespace(id="c", function=SimpleNamespace(name="t", arguments="{}"))
    looping = _completion(None, [tool_call])
    client = MagicMock()
    # синтез-цикл прогоняется дважды: попытка + один повтор перед фолбэком (D4),
    # поэтому два «зацикленных» ответа
    client.chat.completions.create = AsyncMock(
        side_effect=[triage, plan, looping, looping]
    )
    monkeypatch.setattr(llm, "get_client", lambda: client)

    session = MagicMock()
    session.initialize = AsyncMock()
    session.list_tools = AsyncMock(return_value=SimpleNamespace(tools=[]))
    # дедуп: session.call_tool для инструмента "t" выполняется только один раз
    session.call_tool = AsyncMock(
        side_effect=[_tool_result("[]"), _tool_result("[]"), _tool_result("{}")]
    )
    monkeypatch.setattr(chat, "stdio_client", lambda params: AsyncCM(("r", "w")))
    monkeypatch.setattr(chat, "ClientSession", lambda r, w: AsyncCM(session))

    async def _fake_rerank(c, query, candidates, top_k=6):
        return candidates

    monkeypatch.setattr(chat.retrieval, "rerank", _fake_rerank)

    # tool_call с одинаковыми args => дедуп сработает, достаточно 3 вызовов (datasets+dashboards+tool)
    result = asyncio.run(chat.chat_agent("вопрос", dashboard_id=1, history=[]))
    assert "Не удалось" in result["reply"]
    assert "_no_cache" not in result
    assert chat._chat_cache.get(chat.normalize_question("вопрос", 1)) is None


# --- реплей кешированного ответа ------------------------------------------


def test_stream_reply_keeps_newlines():
    """Реплей кеша обязан отдать ответ дословно: переносы строк — разметка."""
    got = []

    async def emit(e):
        got.append(e["text"])

    reply = "строка1\nстрока2 конец"
    asyncio.run(chat._stream_reply(emit, reply))
    assert "".join(got) == reply


# --- канал А: данные графиков с экрана ------------------------------------


_SCREEN_ITEM = {
    "chart_id": 7,
    "slice_name": "Итог",
    "viz_type": "table",
    "colnames": ["v"],
    "rows": [{"v": 42}],
    "total_rows": 1,
    "truncated": False,
    "filters_applied": True,
}


def _screen_env(monkeypatch, client):
    """Моки MCP/rerank для data-пути (каталог + обзор дашборда, без pre-fetch)."""
    monkeypatch.setattr(llm, "get_client", lambda: client)
    session = MagicMock()
    session.initialize = AsyncMock()
    session.list_tools = AsyncMock(return_value=SimpleNamespace(tools=[]))
    session.call_tool = AsyncMock(return_value=_tool_result("[]"))
    monkeypatch.setattr(chat, "stdio_client", lambda params: AsyncCM(("r", "w")))
    monkeypatch.setattr(chat, "ClientSession", lambda r, w: AsyncCM(session))

    async def _fake_rerank(c, query, candidates, top_k=6):
        return candidates

    monkeypatch.setattr(chat.retrieval, "rerank", _fake_rerank)
    return session


def test_chat_uses_screen_data_for_prefetch(monkeypatch):
    """С charts_data pre-fetch не ходит в MCP, а блок данных — с экрана."""
    client = MagicMock()
    client.chat.completions.create = AsyncMock(
        side_effect=[
            _completion('{"intent": "dashboard_question", "refined_query": "итог"}'),
            _completion('{"steps": []}'),
            _completion('{"suggestions": []}'),
        ]
    )
    _screen_env(monkeypatch, client)

    captured = {}

    async def fake_exec(
        client_, session, tools, message, history, plan, candidates, dashboard_id, **kw
    ):
        captured["prefetched"] = kw.get("prefetched_text", "")
        captured["screen"] = kw.get("screen")
        return {"reply": "ok", "references": []}

    monkeypatch.setattr(chat, "_execute_and_synthesize", fake_exec)

    asyncio.run(
        chat.chat_agent(
            "сколько всего?", dashboard_id=1, charts_data=[_SCREEN_ITEM]
        )
    )

    assert "С ЭКРАНА" in captured["prefetched"]
    assert "42" in captured["prefetched"]
    assert bool(captured["screen"]) is True


def test_chat_with_screen_data_skips_cache(monkeypatch):
    """Кеш мимо: ответ на фильтрованный экран нельзя реплеить другому запросу."""
    client = MagicMock()
    client.chat.completions.create = AsyncMock(
        side_effect=[
            _completion('{"intent": "dashboard_question", "refined_query": "итог"}'),
            _completion('{"steps": []}'),
            _completion('{"suggestions": []}'),
        ]
    )
    _screen_env(monkeypatch, client)

    async def fake_exec(*args, **kw):
        return {"reply": "ok", "references": []}

    monkeypatch.setattr(chat, "_execute_and_synthesize", fake_exec)

    asyncio.run(
        chat.chat_agent("сколько всего?", dashboard_id=1, charts_data=[_SCREEN_ITEM])
    )
    assert chat._chat_cache.get(chat.normalize_question("сколько всего?", 1)) is None


# --- телеметрия конвейера --------------------------------------------------


def test_chat_logs_telemetry_line(monkeypatch, caplog):
    """Одна строка метрик на запрос — без текста вопроса и ответа."""
    client = MagicMock()
    client.chat.completions.create = AsyncMock(
        side_effect=[
            _completion('{"intent": "dashboard_question", "refined_query": "итог"}'),
            _completion('{"steps": []}'),
            _completion('{"suggestions": []}'),
        ]
    )
    _screen_env(monkeypatch, client)

    async def fake_exec(*args, **kw):
        return {"reply": "ответ", "references": []}

    monkeypatch.setattr(chat, "_execute_and_synthesize", fake_exec)

    with caplog.at_level(logging.INFO, logger="ai-insights.chat"):
        asyncio.run(
            chat.chat_agent("сколько всего?", dashboard_id=1, charts_data=[_SCREEN_ITEM])
        )

    line = next(m for m in caplog.messages if m.startswith("chat_telemetry "))
    payload = json.loads(line[len("chat_telemetry ") :])
    assert payload["intent"] == "dashboard_question"
    assert payload["screen_charts"] == 1
    assert payload["reply_chars"] == len("ответ")
    assert "total_ms" in payload and "triage" in payload["stage_ms"]
    # пользовательский текст в логи не попадает
    assert "сколько всего?" not in line and "ответ" not in payload.values()


# --- стриминг событий «мышления» (emit) -----------------------------------


def test_chat_agent_smalltalk_streams_real_tokens(monkeypatch):
    client = MagicMock()
    client.chat.completions.create = AsyncMock(
        side_effect=[
            _completion('{"intent": "smalltalk", "refined_query": ""}'),
            AsyncStream([delta("Привет "), delta("друг")]),
            _completion('{"suggestions": ["Показать дашборды"]}'),
        ]
    )
    monkeypatch.setattr(llm, "get_client", lambda: client)

    events = []

    async def emit(e):
        events.append(e)

    result = asyncio.run(chat.chat_agent("привет", dashboard_id=1, history=[], emit=emit))

    assert any(e["type"] == "stage" and e["stage"] == "triage" for e in events)
    tokens = "".join(e["text"] for e in events if e["type"] == "token")
    assert tokens.strip() == "Привет друг"
    assert result["reply"] == "Привет друг"
    assert result["suggestions"] == ["Показать дашборды"]


def test_chat_agent_data_path_streams_stages_tool_and_tokens(monkeypatch):
    tc = SimpleNamespace(
        index=0, id="c", function=SimpleNamespace(name="get_dataset", arguments="{}")
    )
    client = MagicMock()
    client.chat.completions.create = AsyncMock(
        side_effect=[
            _completion('{"intent": "data_question", "refined_query": "прибыль"}'),
            _completion('{"steps": []}'),
            AsyncStream([delta(None, [tc])]),
            AsyncStream(
                [delta("смотрите "), delta("дашборд Прибыль"), delta(" и Продажи")]
            ),
            _completion('{"suggestions": ["Разбить по регионам"]}'),
        ]
    )
    monkeypatch.setattr(llm, "get_client", lambda: client)

    session = MagicMock()
    session.initialize = AsyncMock()
    session.list_tools = AsyncMock(return_value=SimpleNamespace(tools=[]))
    session.call_tool = AsyncMock(
        side_effect=[
            _tool_result("[]"),
            _tool_result(
                '[{"id": 7, "title": "Прибыль", "slug": "profit"},'
                ' {"id": 1, "title": "Продажи", "slug": "sales"}]'
            ),
            _tool_result("{}"),
        ]
    )
    monkeypatch.setattr(chat, "stdio_client", lambda params: AsyncCM(("r", "w")))
    monkeypatch.setattr(chat, "ClientSession", lambda r, w: AsyncCM(session))

    async def _fake_rerank(c, query, candidates, top_k=6):
        return candidates

    monkeypatch.setattr(chat.retrieval, "rerank", _fake_rerank)

    events = []

    async def emit(e):
        events.append(e)

    result = asyncio.run(chat.chat_agent("где прибыль", dashboard_id=1, history=[], emit=emit))

    stages = [e["stage"] for e in events if e["type"] == "stage"]
    assert stages == ["triage", "retrieve", "rerank", "plan", "execute", "synthesize"]
    assert any(e["type"] == "tool" and e["name"] == "get_dataset" for e in events)
    tokens = "".join(e["text"] for e in events if e["type"] == "token")
    assert "Прибыль" in tokens
    assert result["reply"] == "смотрите дашборд Прибыль и Продажи"
    assert result["references"] and result["references"][0]["slug"] == "profit"
    # «Продажи» (id=1) — это открытый дашборд: сноски на него быть не должно
    assert all(r["slug"] != "sales" for r in result["references"])
