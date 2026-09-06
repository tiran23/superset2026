"""Чат-агент AI Insights (эндпоинт /chat).

Конвейер: cache → триаж → retrieve → rerank → plan → execute → synthesize.
Отвечает строго по данным (grounding), указывает, где смотреть.
"""
import json
import logging
import os
import re
import time
from typing import Optional

from mcp import ClientSession
from mcp.client.stdio import stdio_client

import agent
import core.llm as llm
import core.retrieval as retrieval
from core.cache import TTLCache, normalize_question
from core.frontend_data import ChartsIndex
from core.prompts import (
    CHAT_PLAN_PROMPT,
    CHAT_SMALLTALK_PROMPT,
    CHAT_SUGGEST_PROMPT,
    CHAT_SYNTH_PROMPT,
    CHAT_SYNTH_STREAM_PROMPT,
    CHAT_TRIAGE_PROMPT,
)

logger = logging.getLogger("ai-insights.chat")

HISTORY_DEPTH = int(os.environ.get("AI_CHAT_HISTORY_DEPTH", "6"))
_chat_cache = TTLCache(maxsize=256, ttl=int(os.environ.get("AI_CHAT_CACHE_TTL", "3600")))

_STAGE_LABELS = {
    "triage": "Анализирую запрос",
    "retrieve": "Ищу источники данных",
    "rerank": "Отбираю релевантные источники",
    "plan": "Составляю план",
    "execute": "Собираю данные",
    "synthesize": "Формулирую ответ",
}


async def _emit(emit, event: dict) -> None:
    if emit is not None:
        await emit(event)


async def _emit_stage(emit, stage: str) -> None:
    await _emit(emit, {"type": "stage", "stage": stage, "label": _STAGE_LABELS.get(stage, stage)})


async def _stream_reply(emit, reply: str) -> None:
    """Транслирует готовый ответ кусками (кешированный путь)."""
    if emit is None or not reply:
        return
    # режем по границам слов, СОХРАНЯЯ исходные разделители в самом токене —
    # иначе переносы строк превращались в пробелы и markdown-разметка ломалась
    for word in re.findall(r"\S+\s*", reply):
        await _emit(emit, {"type": "token", "text": word})


def _history_messages(history: Optional[list]) -> list:
    items = (history or [])[-HISTORY_DEPTH:]
    out = []
    for item in items:
        role = item.get("role") if isinstance(item, dict) else getattr(item, "role", None)
        content = (
            item.get("content") if isinstance(item, dict) else getattr(item, "content", None)
        )
        if role in ("user", "assistant") and content:
            out.append({"role": role, "content": content})
    return out


def _candidates_summary(candidates: list) -> str:
    lines = []
    for c in candidates:
        name = c.get("name") or c.get("title") or ""
        slug = f" slug={c.get('slug')}" if c.get("slug") else ""
        desc = f" — {c.get('description')}" if c.get("description") else ""
        lines.append(f"- [{c.get('type')}] id={c.get('id')} «{name}»{slug}{desc}")
    return "\n".join(lines) if lines else "(источники не найдены)"


# потолок размера готовых объяснений в промпте — у дашборда с 30 графиками их текст
# (3–5 предложений на график) иначе вытеснит из контекста данные от инструментов
_INSIGHTS_MAX_CHARS = 4000


def _insights_summary(insights: Optional[list]) -> str:
    """Текст готовых AI-объяснений графиков (приходят с фронта) для контекста."""
    if not insights:
        return ""
    lines = []
    for item in insights:
        if isinstance(item, dict):
            chart_id = item.get("chart_id") or item.get("id") or ""
            text = (item.get("text") or "").strip()
            if text:
                lines.append(f"- график {chart_id}: {text}")
        elif isinstance(item, str) and item.strip():
            lines.append(f"- {item.strip()}")
    return "\n".join(lines)[:_INSIGHTS_MAX_CHARS]


async def _suggest(
    client, message: str, reply: str, candidates: list, charts: list = None
) -> list:
    """Генерирует 3–4 коротких follow-up подсказки (кнопки) по вопросу и ответу.

    Подсказки заземляются на доступные источники и графики дашборда — чтобы не
    предлагать то, на что ассистент не сможет ответить. Best-effort.
    """
    try:
        ctx = _candidates_summary(candidates) if candidates else ""
        charts_ctx = _charts_summary(charts or [])
        if charts_ctx:
            ctx = f"{ctx}\nГрафики дашборда:\n{charts_ctx}" if ctx else charts_ctx
        resp = await client.chat.completions.create(
            model=llm.triage_model(),
            messages=[
                {"role": "system", "content": CHAT_SUGGEST_PROMPT},
                {
                    "role": "user",
                    "content": f"Вопрос: {message}\nОтвет: {reply}\n"
                    f"Доступные данные (предлагай только то, на что можно ответить "
                    f"по ним):\n{ctx}",
                },
            ],
            response_format={"type": "json_object"},
            max_tokens=160,
        )
        data = json.loads(resp.choices[0].message.content or "{}")
        out = []
        for item in data.get("suggestions") or []:
            if isinstance(item, str) and item.strip():
                out.append(item.strip()[:60])
            if len(out) >= 4:
                break
        return out
    except Exception as ex:  # noqa: BLE001
        logger.warning("Не удалось сгенерировать подсказки: %s", ex)
        return []


async def _triage(client, message: str) -> dict:
    resp = await client.chat.completions.create(
        model=llm.triage_model(),
        messages=[
            {"role": "system", "content": CHAT_TRIAGE_PROMPT},
            {"role": "user", "content": message},
        ],
        response_format={"type": "json_object"},
        max_tokens=200,
    )
    try:
        return json.loads(resp.choices[0].message.content or "{}")
    except json.JSONDecodeError:
        return {"intent": "data_question", "refined_query": message}


async def _smalltalk(
    client, message: str, history: Optional[list], emit=None, insights_text: str = ""
) -> str:
    system = CHAT_SMALLTALK_PROMPT
    if insights_text:
        system += (
            "\n\nГотовые AI-объяснения графиков текущего дашборда (можешь опереться "
            "на них, не выдумывая новых цифр):\n" + insights_text
        )
    messages = [{"role": "system", "content": system}]
    messages += _history_messages(history)
    messages.append({"role": "user", "content": message})

    if emit is None:
        resp = await client.chat.completions.create(
            model=llm.chat_model(), messages=messages, max_tokens=500
        )
        return (resp.choices[0].message.content or "").strip()

    stream = await client.chat.completions.create(
        model=llm.chat_model(), messages=messages, stream=True, max_tokens=500
    )
    parts = []
    async for chunk in stream:
        if not chunk.choices:
            continue
        delta = chunk.choices[0].delta
        if delta is not None and getattr(delta, "content", None):
            parts.append(delta.content)
            await _emit(emit, {"type": "token", "text": delta.content})
    return "".join(parts).strip()


def _dashboard_url(c: dict) -> Optional[str]:
    """Авторитетный URL дашборда: из API (как строит Superset), иначе по ID.

    По ID-роуту ссылка резолвится всегда; slug может быть устаревшим/пустым —
    поэтому slug в URL отдельно не подставляем (это и давало 404 на сноске)."""
    api_url = c.get("url")
    if api_url:
        return api_url
    cid = c.get("id")
    return f"/superset/dashboard/{cid}/" if cid is not None else None


def _match_references(reply: str, candidates: list, dashboard_id=None) -> list:
    """Сопоставляет упомянутые в ответе дашборды → references для UI.

    Берёт ссылки ТОЛЬКО из реальных кандидатов (живой каталог), а не из текста
    модели — модель может выдумать slug, и сноска ведёт на 404.

    Дашборд, на котором пользователь сейчас находится, из сносок исключается —
    ссылка «перейти туда, где ты уже есть» бесполезна. Сравнение id через ``str()``
    нормализует типы: id кандидата приходит из каталога MCP, а параметр — из
    тикета или тела запроса, и совпадение не должно зависеть от их типа.
    """
    references: list = []
    seen = set()
    low = (reply or "").lower()
    current = None if dashboard_id is None else str(dashboard_id)
    for c in candidates:
        if c.get("type") != "dashboard":
            continue
        cid = c.get("id")
        if current is not None and cid is not None and str(cid) == current:
            continue
        title = c.get("title") or c.get("name") or ""
        slug = c.get("slug")
        key = slug or title or c.get("id")
        if not title or key in seen or title.lower() not in low:
            continue
        seen.add(key)
        ref = {"type": "dashboard", "title": title}
        if slug:
            ref["slug"] = slug
        url = _dashboard_url(c)
        if url:
            ref["url"] = url
        references.append(ref)
    return references


async def _gather_candidates(session: ClientSession) -> list:
    candidates: list = []
    for tool_name, ctype in (("list_datasets", "dataset"), ("list_dashboards", "dashboard")):
        try:
            result = await session.call_tool(tool_name, arguments={})
            # FastMCP отдаёт список несколькими блоками — парсим поблочно
            # (иначе json.loads → «Extra data» и каталог пустой)
            items = agent.parse_tool_list(result.content)
            for item in items:
                if isinstance(item, dict):
                    item["type"] = ctype
                    candidates.append(item)
        except Exception as ex:  # noqa: BLE001
            logger.warning("Сбор кандидатов через %s не удался: %s", tool_name, ex)
    return candidates


async def _dashboard_overview(session: ClientSession, dashboard_id) -> dict:
    """Обзор текущего дашборда: ``{title, charts:[{id,name,viz_type}], datasets}``.

    Нужен, чтобы ассистент мог «разобраться» с дашбордом (описать его и ответить по
    графикам), а не отвечать «дашборд не найден».
    """
    empty = {"title": None, "charts": [], "datasets": []}
    if not dashboard_id:
        return empty
    try:
        result = await session.call_tool(
            "get_dashboard", arguments={"dashboard_id": dashboard_id}
        )
        data = json.loads(agent.tool_result_to_text(result.content) or "{}")
        if not isinstance(data, dict):
            return empty
        charts = [
            {
                "id": c.get("id"),
                "name": c.get("slice_name") or c.get("name"),
                "viz_type": c.get("viz_type"),
            }
            for c in (data.get("charts") or [])
            if isinstance(c, dict) and c.get("id") is not None
        ]
        datasets = [d for d in (data.get("datasets") or []) if isinstance(d, dict)]
        return {"title": data.get("title"), "charts": charts, "datasets": datasets}
    except Exception as ex:  # noqa: BLE001
        logger.warning("Не удалось получить обзор дашборда %s: %s", dashboard_id, ex)
        return empty


def _charts_summary(charts: list) -> str:
    if not charts:
        return ""
    return "\n".join(
        f"- id={c.get('id')} «{c.get('name')}» ({c.get('viz_type')})" for c in charts
    )


# Детерминированный pre-fetch данных графиков. Не полагаемся на то, решит ли модель
# вызвать get_chart_data (часто пасует, отсылая «посмотрите на дашборде», особенно на
# вопросы вроде «какое самое популярное имя») — сами тянем данные самых релевантных
# вопросу графиков и кладём в контекст синтеза (08-agent-eval-findings.md).
_PREFETCH_CHARTS = int(os.environ.get("AI_PREFETCH_CHARTS", "3"))
_PREFETCH_ROWS = int(os.environ.get("AI_PREFETCH_ROWS", "12"))


def _extract_rows(data: dict) -> list:
    """Строки данных из ответа get_chart_data (``{result:[{data:[...]}]}``)."""
    if not isinstance(data, dict):
        return []
    for query in data.get("result", []) or []:
        rows = query.get("data")
        if isinstance(rows, list) and rows:
            return rows
    return []


async def _prefetch_chart_data(session, client, query: str, charts: list) -> str:
    """Тянет данные top-N релевантных вопросу графиков дашборда → компактный текст
    для контекста синтеза. Так у модели уже есть цифры и ей нечего отсылать «к графику»."""
    usable = [c for c in charts if c.get("id") is not None]
    if not usable:
        return ""
    # ранжируем графики по релевантности вопросу (эмбеддинги — мультиязычно,
    # «популярное имя» ↔ «Boy Name Cloud»)
    cands = [
        {
            "type": "chart",
            "name": c.get("name"),
            "description": c.get("viz_type"),
            "id": c.get("id"),
        }
        for c in usable
    ]
    ranked = await retrieval.rerank(client, query, cands, top_k=_PREFETCH_CHARTS)
    lines: list = []
    for c in ranked:
        cid = c.get("id")
        try:
            result = await session.call_tool(
                "get_chart_data", arguments={"chart_id": cid}
            )
            data = json.loads(agent.tool_result_to_text(result.content) or "{}")
        except Exception as ex:  # noqa: BLE001
            logger.warning("Pre-fetch графика %s не удался: %s", cid, ex)
            continue
        name = c.get("name") or f"график {cid}"
        viz = c.get("description") or ""
        rows = _extract_rows(data)
        if rows:
            shown = json.dumps(rows[:_PREFETCH_ROWS], ensure_ascii=False)
            lines.append(f"- «{name}» ({viz}): {shown}")
        elif isinstance(data, dict) and (
            data.get("no_data") or data.get("no_query_context")
        ):
            lines.append(f"- «{name}» ({viz}): данных нет")
    if not lines:
        return ""
    return (
        "ДАННЫЕ ключевых графиков дашборда (получены заранее — отвечай ПО НИМ цифрами, "
        "не отсылай пользователя к дашборду):\n" + "\n".join(lines)
    )


def _match_chart_references(reply: str, charts: list) -> list:
    """Ссылки на графики, чьё название упомянуто в ответе (для подсветки в UI).

    Совпадение по подстроке названия: если модель перефразирует/переведёт название —
    сноска не добавится (известное ограничение, не ошибка).
    """
    refs: list = []
    seen = set()
    low = (reply or "").lower()
    for c in charts:
        name = (c.get("name") or "").strip()
        cid = c.get("id")
        if not name or cid is None or cid in seen or name.lower() not in low:
            continue
        seen.add(cid)
        refs.append({"type": "chart", "chart_id": cid, "title": name})
    return refs


def _build_references(
    reply: str, candidates: list, dash_charts: list, dashboard_id=None
) -> list:
    """Сноски ответа: дашборды-кандидаты + графики дашборда, упомянутые в ответе."""
    return _match_references(reply, candidates, dashboard_id) + _match_chart_references(
        reply, dash_charts
    )


def _linkify_chart_mentions(reply: str, charts: list) -> str:
    """Оборачивает упомянутые названия графиков в markdown-ссылки ``[name](#chart-<id>)``.

    Ссылка ведёт на якорь ``#chart-<id>`` — фронт перехватывает клик и подсвечивает
    график прямо на дашборде, поэтому ссылки оказываются ВНУТРИ текста (по месту
    упоминания), а не свалены в конце сообщения.

    Одноимённые графики — частый случай: один «slice_name» с разным viz_type
    (например «Vaccine Candidates per Phase» как гистограмма и как круговая) —
    разводятся по ПОРЯДКУ упоминания в тексте: k-е упоминание имени ведёт на k-й
    такой график в порядке их следования на дашборде. Тип графика модель пишет
    рядом в скобках, так что одинаковые названия различимы визуально.
    """
    if not reply or not charts:
        return reply
    # снимаем ранее проставленные #chart-ссылки (они могли попасть в историю и быть
    # сымитированы моделью) — иначе повторная линкификация вложит ссылку в ссылку
    reply = re.sub(r"\[([^\]]+)\]\(#chart-[^)]*\)", r"\1", reply)
    # очередь id по каждому имени (ключ — в нижнем регистре), в порядке графиков
    queues: dict = {}
    order: list = []
    for c in charts:
        name = (c.get("name") or "").strip()
        cid = c.get("id")
        if not name or cid is None:
            continue
        key = name.lower()
        if key not in queues:
            queues[key] = []
            order.append(name)
        queues[key].append(cid)
    if not order:
        return reply
    # длинные имена — раньше, чтобы более короткое название не «съело» длинное
    # (например «… per Country» внутри «… per Country & Stage»)
    order.sort(key=len, reverse=True)
    pattern = re.compile("|".join(re.escape(n) for n in order), re.IGNORECASE)
    cursors = {k: 0 for k in queues}

    def repl(match: "re.Match") -> str:
        text = match.group(0)
        key = text.lower()
        ids = queues.get(key, [])
        i = cursors.get(key, 0)
        if i >= len(ids):
            return text  # упоминаний больше, чем графиков — оставляем как есть
        cursors[key] = i + 1
        return f"[{text}](#chart-{ids[i]})"

    return pattern.sub(repl, reply)


def _dashboard_context_block(dashboard_id, overview: dict) -> str:
    """Блок системного промпта про текущий дашборд (название, графики, датасеты)."""
    if not dashboard_id:
        return ""
    title = overview.get("title")
    block = f"\n\nТекущий дашборд id={dashboard_id}" + (
        f" «{title}»." if title else "."
    )
    charts = overview.get("charts") or []
    if charts:
        block += (
            "\nГрафики этого дашборда (чтобы ответить ЦИФРАМИ — вызови "
            "get_chart_data(<id>) нужного графика, не отсылай пользователя «к "
            "графику»). Называй графики РОВНО этими названиями (как ниже, НЕ переводи "
            "и НЕ перефразируй) — иначе не построится кликабельная ссылка на график:\n"
            + _charts_summary(charts)
        )
    datasets = overview.get("datasets") or []
    ds_names = ", ".join(d.get("name") for d in datasets if d.get("name"))
    if ds_names:
        block += f"\nДатасеты дашборда: {ds_names}."
    block += (
        "\nЭто ТЕКУЩИЙ дашборд пользователя — у тебя есть к нему доступ через "
        "перечисленные графики/датасеты и инструменты (get_dashboard, "
        "get_chart_data). НИКОГДА не отвечай, что дашборд «не найден» или «нет "
        "информации»: разберись по его графикам/датасетам и опиши его."
    )
    return block


async def _plan(client, query: str, candidates: list) -> dict:
    resp = await client.chat.completions.create(
        model=llm.chat_model(),
        messages=[
            {"role": "system", "content": CHAT_PLAN_PROMPT},
            {
                "role": "user",
                "content": f"Вопрос: {query}\nИсточники:\n{_candidates_summary(candidates)}",
            },
        ],
        response_format={"type": "json_object"},
        max_tokens=400,
    )
    try:
        return json.loads(resp.choices[0].message.content or "{}")
    except json.JSONDecodeError:
        return {"steps": []}


def _parse_synth(content: Optional[str]) -> dict:
    """Извлекает текст ответа из JSON синтеза.

    Ссылки (references) из ответа модели НЕ используем — её slug бывает выдуман и
    ведёт на 404; их строит ``_match_references`` по реальным кандидатам.
    """
    try:
        data = json.loads(content or "{}")
    except json.JSONDecodeError:
        return {"reply": (content or "").strip()}
    return {"reply": data.get("reply", "")}


async def _execute_and_synthesize(
    client,
    session: ClientSession,
    openai_tools: list,
    message: str,
    history: Optional[list],
    plan: dict,
    candidates: list,
    dashboard_id: Optional[int],
    emit=None,
    insights_text: str = "",
    dashboard_overview: Optional[dict] = None,
    prefetched_text: str = "",
    screen: Optional[ChartsIndex] = None,
) -> dict:
    """Выполняет план через MCP-инструменты и синтезирует ответ строго по данным."""
    dashboard_overview = dashboard_overview or {}
    dash_charts = dashboard_overview.get("charts") or []
    base_prompt = CHAT_SYNTH_STREAM_PROMPT if emit is not None else CHAT_SYNTH_PROMPT
    system = (
        base_prompt
        + "\n\nРелевантные источники:\n"
        + _candidates_summary(candidates)
        + "\n\nПлан сбора данных:\n"
        + json.dumps(plan, ensure_ascii=False)
    )
    if insights_text:
        system += (
            "\n\nГотовые AI-объяснения графиков текущего дашборда (используй как "
            "дополнительный контекст, не противоречь им и не выдумывай новых цифр):\n"
            + insights_text
        )
    system += _dashboard_context_block(dashboard_id, dashboard_overview)
    if prefetched_text:
        system += "\n\n" + prefetched_text

    # свежие сообщения на каждую попытку: tool-loop мутирует список (добавляет
    # вызовы инструментов), поэтому для повтора собираем его заново
    def _fresh_messages():
        msgs = [{"role": "system", "content": system}]
        msgs += _history_messages(history)
        msgs.append({"role": "user", "content": message})
        return msgs

    fallback = {
        "reply": "Не удалось собрать достаточно данных для точного ответа. "
        "Уточните вопрос или посмотрите доступные дашборды.",
        "references": [],
        "_no_cache": True,
    }

    async def tool_override(name: str, arguments_json: str):
        """Данные с экрана вместо похода в MCP: они учитывают фильтры дашборда."""
        if name != "get_chart_data" or not screen:
            return None
        try:
            args = json.loads(arguments_json or "{}")
        except json.JSONDecodeError:
            return None
        payload = screen.tool_payload(args.get("chart_id"))
        return json.dumps(payload, ensure_ascii=False) if payload else None

    if emit is None:
        content = await agent.run_tool_loop(
            client, llm.chat_model(), session, _fresh_messages(), openai_tools,
            max_tokens=900, tool_override=tool_override,
        )
        if content is None:
            # tool-loop иногда обрывается по застою/лимиту (повторные вызовы) — даём
            # один повтор на свежих сообщениях перед фолбэком (док 08, D4)
            logger.info("Чат: пустой tool-loop, повтор перед фолбэком")
            content = await agent.run_tool_loop(
                client, llm.chat_model(), session, _fresh_messages(), openai_tools,
                max_tokens=900, tool_override=tool_override,
            )
        if content is None:
            logger.warning("Чат: фолбэк — tool-loop без ответа после повтора")
            return fallback
        parsed = _parse_synth(content)
        reply = parsed["reply"]
        # ссылки строим по реальным кандидатам и графикам, а не по slug из ответа
        # модели (модель может выдумать slug → сноска вела на 404)
        references = _build_references(reply, candidates, dash_charts, dashboard_id)
        # графики делаем кликабельными ПО МЕСТУ в тексте (а не сноской в конце)
        reply = _linkify_chart_mentions(reply, dash_charts)
        return {"reply": reply, "references": references}

    answer_started = {"value": False}

    async def on_token(text):
        if not answer_started["value"]:
            answer_started["value"] = True
            await _emit_stage(emit, "synthesize")
        await _emit(emit, {"type": "token", "text": text})

    async def on_tool(name):
        await _emit(emit, {"type": "tool", "name": name})

    content = await agent.run_tool_loop_stream(
        client,
        llm.chat_model(),
        session,
        _fresh_messages(),
        openai_tools,
        on_token=on_token,
        on_tool=on_tool,
        max_tokens=900,
        tool_override=tool_override,
    )
    if content is None and not answer_started["value"]:
        # повтор только если в UI ещё не ушло ни одного токена (иначе склеится
        # с ответом второй попытки); см. док 08, D4
        logger.info("Чат(стрим): пустой tool-loop без токенов, повтор перед фолбэком")
        content = await agent.run_tool_loop_stream(
            client,
            llm.chat_model(),
            session,
            _fresh_messages(),
            openai_tools,
            on_token=on_token,
            on_tool=on_tool,
            max_tokens=900,
            tool_override=tool_override,
        )
    if content is None:
        logger.warning("Чат: фолбэк — tool-loop без ответа после повтора")
        return fallback
    reply = content.strip()
    references = _build_references(reply, candidates, dash_charts, dashboard_id)
    # графики делаем кликабельными ПО МЕСТУ в тексте (а не сноской в конце)
    reply = _linkify_chart_mentions(reply, dash_charts)
    return {"reply": reply, "references": references}


# Маркеры приветствия/болтовни — чтобы НЕ перепутать их с вопросом про данные.
_SMALLTALK_MARKERS = (
    "привет", "здравств", "спасибо", "благодар", "пока", "кто ты", "что ты умеешь",
    "как дела", "hello", "thanks", "thank you",
)


def _looks_substantive(message: str) -> bool:
    """Содержательный вопрос (а не приветствие/болтовня): ≥2 слов и без явных
    приветственных маркеров. Нужен, чтобы триаж не «терял» вопросы про данные, ошибочно
    относя их к smalltalk (08-agent-eval-findings.md: «какое популярное имя» → smalltalk)."""
    low = (message or "").strip().lower()
    if len(low.split()) < 2:
        return False
    return not any(m in low for m in _SMALLTALK_MARKERS)


async def chat_agent(
    message: str,
    dashboard_id: Optional[int] = None,
    history: Optional[list] = None,
    emit=None,
    insights: Optional[list] = None,
    charts_data: Optional[list] = None,
) -> dict:
    """Полный конвейер ответа чата.

    ``emit`` — необязательный async-колбэк для трансляции хода «мышления» в WS.
    ``insights`` — готовые AI-объяснения графиков дашборда (с фронта) как контекст.
    ``charts_data`` — фактические данные графиков с экрана пользователя.
    """
    t0 = time.monotonic()
    stage_ms: dict = {}

    def mark(stage: str) -> None:
        stage_ms[stage] = round((time.monotonic() - t0) * 1000)

    def log_telemetry(intent_value, cached_flag, reply) -> None:
        """Одна строка метрик на запрос: без текста вопроса и ответа."""
        logger.info(
            "chat_telemetry %s",
            json.dumps(
                {
                    "dashboard_id": dashboard_id,
                    "intent": intent_value,
                    "cached": cached_flag,
                    "screen_charts": len(charts_data or []),
                    "reply_chars": len(reply or ""),
                    "stage_ms": stage_ms,
                    "total_ms": round((time.monotonic() - t0) * 1000),
                    "chat_model": llm.chat_model(),
                },
                ensure_ascii=False,
            ),
        )

    screen = ChartsIndex(charts_data)
    insights_text = _insights_summary(insights)
    # Условие одно и на чтение, и на запись кеша: с историей не кешируем (follow-up),
    # как и при наличии insights (контекст меняется) или данных с экрана (они привязаны
    # к текущим фильтрам) — иначе такому запросу реплеится ответ на голый вопрос.
    cacheable = not (history or []) and not insights_text and not screen
    cache_key = normalize_question(message, dashboard_id)
    cached = _chat_cache.get(cache_key) if cacheable else None
    if cached is not None:
        result = {**cached, "cached": True}
        await _stream_reply(emit, result.get("reply", ""))
        # ранний возврат до триажа: intent здесь ещё не существует
        log_telemetry(None, True, result.get("reply", ""))
        return result

    client = llm.get_client()
    mark("triage")
    await _emit_stage(emit, "triage")
    triage = await _triage(client, message)
    intent = triage.get("intent") or "data_question"
    refined_query = triage.get("refined_query") or message

    # Защита от ложного smalltalk: если открыт дашборд и вопрос содержательный (не
    # приветствие) — почти наверняка спрашивают про его данные. Триаж-mini путал
    # «какое популярное имя» со smalltalk → запрос не доходил до данных/pre-fetch.
    if (
        dashboard_id
        and intent in ("smalltalk", "out_of_scope")
        and _looks_substantive(message)
    ):
        logger.info("Триаж '%s' переопределён на dashboard_question (открыт дашборд)", intent)
        intent = "dashboard_question"

    if intent in ("smalltalk", "out_of_scope"):
        reply = await _smalltalk(
            client, message, history, emit=emit, insights_text=insights_text
        )
        result = {"reply": reply, "references": [], "intent": intent}
        result["suggestions"] = await _suggest(client, message, reply, [])
        if cacheable:
            _chat_cache.set(cache_key, result)
        log_telemetry(intent, False, reply)
        return {**result, "cached": False}

    top_candidates: list = []
    dashboard_overview: dict = {}
    async with stdio_client(agent.server_params()) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            tools = (await session.list_tools()).tools
            openai_tools = agent.tools_to_openai(tools)

            mark("retrieve")
            await _emit_stage(emit, "retrieve")
            candidates = await _gather_candidates(session)
            # обзор текущего дашборда — чтобы «разобраться» с ним и дать ссылки-сноски
            dashboard_overview = await _dashboard_overview(session, dashboard_id)
            mark("rerank")
            await _emit_stage(emit, "rerank")
            top_candidates = await retrieval.rerank(client, refined_query, candidates, top_k=6)
            mark("plan")
            await _emit_stage(emit, "plan")
            plan = await _plan(client, refined_query, top_candidates)
            mark("execute")
            await _emit_stage(emit, "execute")
            # детерминированно тянем данные релевантных графиков текущего дашборда —
            # чтобы ассистент отвечал цифрами, а не «посмотрите на дашборде»
            prefetched = (
                screen.prompt_block()
                if screen
                else await _prefetch_chart_data(
                    session, client, refined_query,
                    dashboard_overview.get("charts") or [],
                )
            )
            result = await _execute_and_synthesize(
                client, session, openai_tools, message, history,
                plan, top_candidates, dashboard_id, emit=emit,
                insights_text=insights_text, dashboard_overview=dashboard_overview,
                prefetched_text=prefetched, screen=screen,
            )

    result["intent"] = intent
    no_cache = result.pop("_no_cache", False)
    if not no_cache:
        result["suggestions"] = await _suggest(
            client, message, result.get("reply", ""),
            top_candidates, dashboard_overview.get("charts") or [],
        )
    if cacheable and not no_cache:
        _chat_cache.set(cache_key, result)
    log_telemetry(intent, False, result.get("reply", ""))
    return {**result, "cached": False}
