"""Audit event logger — пишет события в stdout структурированным JSON."""
from __future__ import annotations

import json
import sys
import uuid
from datetime import datetime, timezone
from typing import Any

from flask import has_request_context, request, session

from superset.utils.log import AbstractEventLogger


def _get_client_ip() -> str | None:
    if not has_request_context():
        return "background-task"
    xff = request.headers.get("X-Forwarded-For")
    if xff:
        return xff.split(",")[0].strip()
    return request.remote_addr


def _get_user_agent() -> str | None:
    if not has_request_context():
        return None
    return request.headers.get("User-Agent")


def _get_session_id() -> str | None:
    """Flask session_id (sid из flask_session/Redis).

    Один и тот же для всех запросов одного юзера в одном браузере
    с момента логина до логаута/протухания. Удобный ключ группировки
    для ИБ. В фоновых задачах Celery сессии нет — вернётся None.
    """
    if not has_request_context():
        return None
    try:
        return getattr(session, "sid", None)
    except Exception:  # pylint: disable=broad-except
        return None


def _get_current_user_info() -> tuple[str | None, str | None]:
    """Достать username и email текущего юзера из flask.g.

    Доступно после логина в любом обработчике запроса.
    В фоновых задачах g.user может отсутствовать — вернётся (None, None).
    """
    if not has_request_context():
        return None, None
    try:
        from flask import g  # pylint: disable=import-outside-toplevel
        user = getattr(g, "user", None)
        if user is None or not getattr(user, "is_authenticated", False):
            return None, None
        return getattr(user, "username", None), getattr(user, "email", None)
    except Exception:  # pylint: disable=broad-except
        return None, None


_AUDIT_SSO_CACHE_KEY = "_audit_sso_sid"


def _get_sso_session_id() -> str | None:
    """Keycloak session_id: claim 'sid' из id_token.

    Кэшируем в session, потому что flask_oidc выкидывает токены после
    истечения access_token, хотя юзер остаётся залогинен.
    """
    if not has_request_context() or not session:
        return None
    cached = session.get(_AUDIT_SSO_CACHE_KEY)
    if isinstance(cached, str):
        return cached
    try:
        token_bundle = session.get("oidc_auth_token")
        if not isinstance(token_bundle, dict):
            return None
        id_token = token_bundle.get("id_token")
        if not isinstance(id_token, str) or id_token.count(".") != 2:
            return None
        import base64  # pylint: disable=import-outside-toplevel
        payload_b64 = id_token.split(".")[1]
        payload_b64 += "=" * (-len(payload_b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(payload_b64))
        sid = payload.get("sid") or payload.get("session_state")
        if isinstance(sid, str):
            session[_AUDIT_SSO_CACHE_KEY] = sid
        return sid
    except Exception:  # pylint: disable=broad-except
        return None


_AUDIT_COMPANY_CACHE_KEY = "_audit_company_name_sso"


def _get_company_name_sso(user_id: int | None) -> str | None:
    """Название компании пользователя из SSO (extra_meta.ext_int_users).

    Значение статичное на всю сессию, поэтому читаем его один раз и кладём
    в flask-сессию: ходить в БД на каждое событие логгер не должен.
    При ошибке не кэшируем, чтобы попробовать снова на следующем событии.
    """
    if not has_request_context() or user_id is None:
        return None
    try:
        if _AUDIT_COMPANY_CACHE_KEY in session:
            return session[_AUDIT_COMPANY_CACHE_KEY]
        from superset.extensions import db  # pylint: disable=import-outside-toplevel
        from superset.korus_plugin.custom_models import (  # pylint: disable=import-outside-toplevel
            ExtIntUser,
        )
        company = (
            db.session.query(ExtIntUser.company_name_sso)
            .filter(ExtIntUser.id == user_id)
            .scalar()
        )
        session[_AUDIT_COMPANY_CACHE_KEY] = company
        return company
    except Exception:  # pylint: disable=broad-except
        return None


def _write_event(event: dict[str, Any]) -> None:
    # ключ дедупликации для ETL: доставка логов at-least-once
    event.setdefault("event_id", str(uuid.uuid4()))
    sys.stdout.write(
        f"AUDIT {json.dumps(event, ensure_ascii=False, default=str)}\n"
    )
    sys.stdout.flush()


def _base_event(action: str, user_id: int | None = None) -> dict[str, Any]:
    username, email = _get_current_user_info()
    return {
        "dttm": datetime.now(timezone.utc).isoformat(),
        "action": action,
        "event_name": None,
        "user_id": user_id,
        "username": username,
        "email": email,
        "company_name_sso": _get_company_name_sso(user_id),
        "impression_id": None,
        "session_id": _get_session_id(),
        "sso_session_id": _get_sso_session_id(),
        "ip": _get_client_ip(),
        "user_agent": _get_user_agent(),
        "dashboard_id": None,
        "slice_id": None,
        "order_id": None,
        "company_id": None,
        "selectors_count": None,
        "exported": False,
        "export_scope": None,
        "export_format": None,
        # поля действий на дашборде, у остальных событий пустые
        "request_type": None,
        "dashboard_url": None,
        "is_default_state": None,
        "duration_ms": None,
        "referrer": request.referrer if has_request_context() and request.referrer else None,
        "context": {},
    }


def _get_request_json_field(field: str) -> str | None:
    """Безопасно достать поле из JSON body запроса.

    collect_request_payload() body не парсит — для эндпоинтов,
    которые принимают JSON (chart/data, client_data), нам нужно
    читать его напрямую.
    """
    if not has_request_context():
        return None
    try:
        body = request.get_json(silent=True)
        if isinstance(body, dict):
            val = body.get(field)
            return val if isinstance(val, str) else None
    except Exception:  # pylint: disable=broad-except
        pass
    return None


def _get_request_form_data_field(field: str) -> Any:
    if not has_request_context():
        return None
    try:
        body = request.get_json(silent=True)
        if isinstance(body, dict):
            fd = body.get("form_data")
            if isinstance(fd, dict):
                return fd.get(field)
    except Exception:  # pylint: disable=broad-except
        pass
    return None


EXPORT_FORMATS = {"csv", "xlsx", "xls"}

# Шумные action, которые не несут аудит-ценности и забивают лог
SKIP_ACTIONS = {
    "events",   # поллинг async-результатов /api/v1/async_event/
}

# Whitelist фронтовых event_name (приходят через action="log").
# Всё остальное (например render_chart — чисто timing) выбрасывается.
FRONTEND_EVENT_WHITELIST = {
    # Навигация
    "spa_navigation",                # SPA-переход на страницу

    # Дашборд
    "mount_dashboard",               # юзер открыл дашборд
    "load_chart",                    # фронт начал грузить чарт (с applied_filters!)
    "change_dashboard_filter",       # юзер применил фильтр на дашборде
    "force_refresh_chart",           # принудительное обновление чарта
    "force_refresh_dashboard",       # принудительное обновление дашборда
    "toggle_edit_dashboard",         # вход/выход из режима редактирования

    # Экспорты (критично для ИБ)
    "export_csv_dashboard_chart",    # экспорт CSV с дашборда
    "export_xlsx_dashboard_chart",   # экспорт XLSX с дашборда
    "chart_download_as_csv",         # скачать чарт как CSV (из Explore)
    "chart_download_as_csv_pivoted", # скачать сводную как CSV
    "chart_download_as_xls",        # скачать чарт как Excel
    "chart_download_as_json",        # скачать чарт как JSON

    # SQL Lab
    "sqllab_download_csv",           # экспорт результата SQL Lab
}

# Бизнес-логирование: одно действие пользователя на дашборде = одна запись.
# Приходит с фронта через /superset/log/ и пишется в общую схему аудита
# как ещё один action, по аналогии с user.login / user.logout.
BUSINESS_EVENT_NAME = "business_dashboard_event"

# action_type из payload -> (action события, request_type из ТЗ)
BUSINESS_ACTIONS = {
    "open": ("dashboard.open", "visualization"),
    "apply": ("dashboard.apply", "visualization"),
    "export": ("dashboard.export", "export"),
}

# Поля внутри form_data, которые оставляем (всё остальное выкидываем)
FORM_DATA_WHITELIST = {
    "slice_id",
    "rls_restriction",
    "row_limit",
    "result_format",
}

# Маппинг type_selector -> ключ в счётчиках
SELECTOR_TYPE_MAP = {
    "Market": "market",
    "Product": "product",
    "Period": "period",
}

try:
    from superset.constants import (
        PERIOD_MAPPING_SELECTOR,
        CUSTOM_PERIOD_SEPARATOR,
    )
except Exception:  # pylint: disable=broad-except
    PERIOD_MAPPING_SELECTOR = {}
    CUSTOM_PERIOD_SEPARATOR = ":"


CUSTOM_PERIOD_TYPE_MAP = {"M": "month", "W": "week", "D": "day"}


def _count_custom_period(label: str) -> tuple[int, str | None]:
    """Посчитать количество периодов в диапазоне вида 'M 2024 01:M 2024 12'.

    Возвращает (count, period_type) где type ∈ {"month", "week", "day", None}.
    """
    try:
        lo, hi = label.split(CUSTOM_PERIOD_SEPARATOR, 1)
        lo_parts = lo.strip().split()
        hi_parts = hi.strip().split()
        if len(lo_parts) != 3 or len(hi_parts) != 3:
            return 1, None
        lo_type, lo_year, lo_num = lo_parts
        hi_type, hi_year, hi_num = hi_parts
        if lo_type != hi_type:
            return 1, None
        pt = CUSTOM_PERIOD_TYPE_MAP.get(lo_type)
        lo_year, hi_year = int(lo_year), int(hi_year)
        lo_num, hi_num = int(lo_num), int(hi_num)
        if lo_type == "M":
            diff = (hi_year - lo_year) * 12 + (hi_num - lo_num) + 1
        elif lo_type == "W":
            diff = (hi_year - lo_year) * 52 + (hi_num - lo_num) + 1
        elif lo_type == "D":
            diff = (hi_year - lo_year) * 365 + (hi_num - lo_num) + 1
        else:
            return 1, None
        return max(1, diff), pt
    except Exception:  # pylint: disable=broad-except
        return 1, None


def _resolve_period(
    label: str, main: tuple[int, str | None] = (1, None)
) -> tuple[int, str | None]:
    """Превратить лейбл периода в (count, period_type).

    period_type ∈ {"month", "week", "day", None}.
    """
    if not label or label == "No selector":
        return 0, None
    params = PERIOD_MAPPING_SELECTOR.get(label)
    if params:
        pt = params.get("period_type")
        cnt = params.get("period_count")
        if cnt is not None:
            return cnt, pt
        if pt == "YTD":
            now = datetime.now(timezone.utc)
            if label == "YTD_month":
                return now.month, "month"
            if label == "YTD_week":
                return now.isocalendar()[1], "week"
    if CUSTOM_PERIOD_SEPARATOR in label:
        return _count_custom_period(label)
    if label in ("analogous_period_last_year", "previous_period"):
        return main[0], main[1]
    return 1, None

# Фронтовые event_name, которые являются экспортами
FRONTEND_EXPORT_EVENTS = {
    "export_csv_dashboard_chart",
    "export_xlsx_dashboard_chart",
    "chart_download_as_csv",
    "chart_download_as_csv_pivoted",
    "chart_download_as_xls",
    "chart_download_as_json",
    "sqllab_download_csv",
}


def _filter_form_data(form_data: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in form_data.items() if k in FORM_DATA_WHITELIST}


def _count_market_product_values(sel: dict[str, Any]) -> int:
    """Посчитать количество выбранных значений для market/product селекторов."""
    for key in ("selected_markets", "selected_products"):
        val = sel.get(key)
        if isinstance(val, list):
            return sum(1 for v in val if v != "No selector")
    return 0


def _count_selectors(
    selectors: list[dict[str, Any]] | None,
) -> dict[str, Any]:
    """Посчитать выбранные значения по типам Market / Product / Period.

    100_Market, 100_Product и Comparison Period в подсчёт не включаются.
    Возвращает {"market": int, "product": int, "period": {"count": int, "type": str|None}}.
    """
    counts: dict[str, Any] = {
        "market": 0,
        "product": 0,
        "period": {"count": 0, "type": None},
    }
    if not selectors:
        return counts
    for sel in selectors:
        type_key = SELECTOR_TYPE_MAP.get(sel.get("type_selector", ""))
        if not type_key:
            continue
        if type_key == "period":
            label = sel.get("selected_period", "")
            cnt, pt = _resolve_period(label) if isinstance(label, str) else (0, None)
            counts["period"]["count"] += cnt
            if pt and not counts["period"]["type"]:
                counts["period"]["type"] = pt
        else:
            counts[type_key] += _count_market_product_values(sel)
    return counts


def _process_backend_record(record: dict[str, Any]) -> dict[str, Any]:
    """Бэковый record: фильтруем form_data (счётчики поднимаются наверх)."""
    if not isinstance(record, dict):
        return record
    processed = dict(record)
    form_data = processed.get("form_data")
    if isinstance(form_data, dict):
        processed["form_data"] = _filter_form_data(form_data)
    return processed


def _to_int(value: Any) -> int | None:
    try:
        return int(value) if value is not None else None
    except (TypeError, ValueError):
        return None


def _to_int_or_str(value: Any) -> int | str | None:
    """Привести к int если возможно, иначе оставить строку (slug)."""
    if value is None:
        return None
    as_int = _to_int(value)
    if as_int is not None:
        return as_int
    return str(value) if value else None


def _detect_export(action: str, form_data: dict[str, Any]) -> tuple[bool, str | None, str | None]:
    """Определить факт экспорта.

    Четыре источника:
    1. action заканчивается на .client_data — корусовские экспорты
    2. form_data.is_export — флаг с фронта на первом /chart/data запросе
       (юзер уже запустил экспорт, данные покидают БД — это момент утечки)
    3. result_format в JSON body запроса — стандартный chart/data с csv/xlsx
    4. result_format в form_data — фолбэк

    Возвращает: (exported, export_scope, export_format)
    """
    # Источник 1: корусовские эндпоинты client_data
    if action.endswith(".client_data"):
        scope = "dashboard" if "Dashboard" in action else "chart"
        export_format = _get_request_json_field("result_format")
        return True, scope, export_format

    # Источник 2: явный флаг от фронта при экспорте.
    is_export = form_data.get("is_export") or _get_request_form_data_field("is_export")
    if is_export:
        fmt = (form_data.get("export_format")
               or _get_request_form_data_field("export_format"))
        return True, "chart", fmt if isinstance(fmt, str) else None

    # Источник 3: result_format в JSON body (стандартный chart/data с csv/xlsx)
    body_fmt = _get_request_json_field("result_format")
    if body_fmt in EXPORT_FORMATS:
        return True, "chart", body_fmt

    # Источник 4: result_format в form_data
    fmt = form_data.get("result_format")
    if isinstance(fmt, str) and fmt in EXPORT_FORMATS:
        return True, "chart", fmt

    return False, None, None


def _build_business_event(
    record: dict[str, Any],
    user_id: int | None,
    dashboard_id: int | None,
) -> dict[str, Any] | None:
    """Собрать событие действия на дашборде из payload фронта.

    Схема общая с остальным аудитом: берём _base_event и заполняем те поля,
    которые знает фронт. Выгрузка заполняет exported / export_scope /
    export_format, как и остальные экспортные события.

    None для неизвестного action_type, чтобы не писать подделанный payload.
    """
    mapping = BUSINESS_ACTIONS.get(record.get("action_type"))
    if mapping is None:
        return None
    action, request_type = mapping

    event = _base_event(action, user_id=user_id)
    event["request_type"] = request_type
    event["impression_id"] = record.get("impression_id")
    # source_id проставляет фронтовый logger middleware
    event["dashboard_id"] = (
        _to_int_or_str(record.get("source_id"))
        or _to_int_or_str(record.get("dashboard_id"))
        or dashboard_id
    )
    event["dashboard_url"] = record.get("dashboard_url")
    event["order_id"] = _to_int(record.get("order_id"))

    selectors = record.get("selectors")
    if isinstance(selectors, list):
        event["selectors_count"] = _count_selectors(selectors)

    if action == "dashboard.open":
        event["is_default_state"] = bool(record.get("is_default_state"))
    if action == "dashboard.export":
        export_format = record.get("export_format")
        event["exported"] = True
        event["export_scope"] = "dashboard"
        event["export_format"] = (
            export_format if isinstance(export_format, str) else None
        )

    return event


def log_business_event(
    record: dict[str, Any],
    user_id: int | None = None,
) -> bool:
    """Записать действие на дашборде. False для неизвестного action_type."""
    event = _build_business_event(record, user_id, None)
    if event is None:
        return False
    _write_event(event)
    return True


class AuditEventLogger(AbstractEventLogger):
    """Кастомный логгер аудита: формирует JSON-событие и пишет в stdout."""

    def log(  # pylint: disable=too-many-arguments
        self,
        user_id: int | None,
        action: str,
        dashboard_id: int | None,
        duration_ms: int | None,
        slice_id: int | None,
        referrer: str | None,
        *args: Any,
        **kwargs: Any,
    ) -> None:
        if action in SKIP_ACTIONS:
            return

        records = kwargs.get("records", [{}]) or [{}]
        for record in records:
            record = record if isinstance(record, dict) else {}

            # Фронтовые события (action="log") — фильтруем по event_name
            # и поднимаем интересные поля наверх.
            if action == "log":
                event_name = record.get("event_name")
                if event_name == BUSINESS_EVENT_NAME:
                    business_event = _build_business_event(
                        record, user_id, dashboard_id
                    )
                    if business_event is not None:
                        _write_event(business_event)
                    continue
                if event_name not in FRONTEND_EVENT_WHITELIST:
                    continue
                impression_id = record.get("impression_id")
                ds_id = _to_int(record.get("source_id")) or dashboard_id
                # Superset передаёт slice_id=0 (не None) когда слайс не определён,
                # поэтому проверяем явно через is None и != 0
                rec_slice = _to_int(record.get("slice_id"))
                sl_id = rec_slice if rec_slice else (slice_id if slice_id else None)
                # Фронтовые экспортные события
                exported = event_name in FRONTEND_EXPORT_EVENTS
                export_scope = "chart" if exported else None
                export_format = None
                if exported and "csv" in event_name:
                    export_format = "csv"
                elif exported and "xls" in event_name:
                    export_format = "xlsx"
                elif exported and "json" in event_name:
                    export_format = "json"
                # context оставляем без полей, которые подняли наверх
                context = {
                    k: v for k, v in record.items()
                    if k not in {"source_id", "slice_id", "impression_id", "event_name"}
                }
                order_id = None
                company_id = None
                selectors_count = None
            else:
                impression_id = None
                ds_id = dashboard_id or _to_int(record.get("dashboard_id"))
                form_data = record.get("form_data") if isinstance(record.get("form_data"), dict) else {}
                # Superset передаёт slice_id=0 (не None) когда слайс не определён,
                # проверяем явно чтобы не потерять реальный 0-id
                sl_id = slice_id if slice_id else _to_int(form_data.get("slice_id"))
                # Если ID не нашёлся — пробуем достать из URL-параметров роута
                # (id_or_slug, pk). Они появляются в context для эндпоинтов
                # вида /api/v1/dashboard/<id_or_slug>/... — slug или числовой ID.
                if ds_id is None and ("Dashboard" in action or "Korus" in action):
                    raw = record.get("id_or_slug") or record.get("pk") or record.get("id")
                    ds_id = _to_int_or_str(raw)
                if sl_id is None and "Chart" in action:
                    raw = record.get("pk") or record.get("id")
                    sl_id = _to_int(raw)
                event_name = None
                context = _process_backend_record(record)

                # order_id, company_id, selectors_count, exported
                order_id = None
                company_id = None
                selectors_count = None
                fd = record.get("form_data") if isinstance(record.get("form_data"), dict) else {}
                rls = fd.get("rls_restriction") if isinstance(fd.get("rls_restriction"), dict) else {}
                if not rls:
                    body_rls = _get_request_form_data_field("rls_restriction")
                    if isinstance(body_rls, dict):
                        rls = body_rls
                if rls.get("column") == "order_id":
                    order_id = _to_int(rls.get("value"))
                company_id = (
                    _to_int(fd.get("company_id"))
                    or _to_int(record.get("company_id"))
                    or _to_int(_get_request_form_data_field("company_id"))
                )
                selectors = fd.get("selectors")
                if not isinstance(selectors, list):
                    body_selectors = _get_request_form_data_field("selectors")
                    if isinstance(body_selectors, list):
                        selectors = body_selectors
                if isinstance(selectors, list):
                    selectors_count = _count_selectors(selectors)
                exported, export_scope, export_format = _detect_export(action, fd)

            username, email = _get_current_user_info()
            event = {
                "dttm": datetime.now(timezone.utc).isoformat(),
                "action": action,
                "event_name": event_name,
                "user_id": user_id,
                "username": username,
                "email": email,
                "company_name_sso": _get_company_name_sso(user_id),
                "impression_id": impression_id,
                "session_id": _get_session_id(),
                "sso_session_id": _get_sso_session_id(),
                "ip": _get_client_ip(),
                "user_agent": _get_user_agent(),
                "dashboard_id": ds_id,
                "slice_id": sl_id,
                "order_id": order_id,
                "company_id": company_id,
                "selectors_count": selectors_count,
                "exported": exported,
                "export_scope": export_scope,
                "export_format": export_format,
                "request_type": None,
                "dashboard_url": None,
                "is_default_state": None,
                "duration_ms": duration_ms,
                "referrer": referrer,
                "context": context,
            }
            _write_event(event)


# /login/ и /logout/ в keycloak_security_manager не обёрнуты в event_logger,
# поэтому факт логина/логаута в аудит не попадает. Подписываемся на
# стандартные сигналы Flask-Login и эмитим события сами.

def _emit_auth_event(action: str, user: Any) -> None:
    user_id = getattr(user, "id", None) if user is not None else None
    event = _base_event(action, user_id=user_id)
    if user is not None:
        event["username"] = getattr(user, "username", None) or event["username"]
        event["email"] = getattr(user, "email", None) or event["email"]
    _write_event(event)


try:
    from flask_login.signals import user_logged_in, user_logged_out

    def _handle_login(sender: Any, user: Any = None, **_: Any) -> None:
        _emit_auth_event("user.login", user)

    def _handle_logout(sender: Any, user: Any = None, **_: Any) -> None:
        _emit_auth_event("user.logout", user)

    # weak=False — чтобы обработчики не были собраны GC
    user_logged_in.connect(_handle_login, weak=False)
    user_logged_out.connect(_handle_logout, weak=False)
except Exception:  # pylint: disable=broad-except
    # если flask_login недоступен — просто не подписываемся
    pass
