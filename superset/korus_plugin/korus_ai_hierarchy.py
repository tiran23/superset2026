from __future__ import annotations

"""Загрузка parent-связей продуктов/рынков для AI-экспорта (LLD-003).

Иерархия хранится в датасетах селекторов (market_order / product2)
колонками *_tag / *_parent_tag. Здесь она вычитывается одним запросом
на группу и отдаётся плоским словарём tag -> {parent_tags} — подъём
по предкам делает korus_ai_export, не зная о БД.
"""

import logging
from typing import Any

import sqlalchemy as sa

from superset.constants import SELECTOR_DATASOURCES
from superset.korus_plugin.korus_utils import KorusUtils

logger = logging.getLogger(__name__)

# группа селекторов -> (ключ датасета, колонка тега, колонка родителя)
_HIERARCHY_SOURCES = {
    "products": ("Product", "prod_tag", "prod_parent_tag"),
    "markets": ("Market", "mkt_tag", "mkt_parent_tag"),
}


def load_parent_maps(order_id: Any) -> dict[str, dict[str, set[str]]]:
    """{'products': {tag: {parent_tag, ...}}, 'markets': {...}} для заказа.

    Продукт может состоять в нескольких иерархиях (hier_num), поэтому
    значение — множество родителей; поиск предка обходит все ветки.

    Ошибка загрузки не валит экспорт: группа вернётся пустой, её селекторы
    уйдут без part_of — контракт это допускает ("иерархия неизвестна").
    """
    maps: dict[str, dict[str, set[str]]] = {}
    for group, (ds_key, tag_col, parent_col) in _HIERARCHY_SOURCES.items():
        try:
            ds, database = KorusUtils.get_selectable_by_name(
                SELECTOR_DATASOURCES[ds_key]
            )
            qry = (
                sa.select(ds.c[tag_col], ds.c[parent_col])
                .select_from(ds)
                .where(ds.c.order_id == order_id)
                .group_by(ds.c[tag_col], ds.c[parent_col])
            )
            parents: dict[str, set[str]] = {}
            with database.get_sqla_engine_with_context() as engine, \
                    engine.connect() as conn:
                for tag, parent_tag in conn.execute(qry):
                    if tag and parent_tag:
                        parents.setdefault(tag, set()).add(parent_tag)
            maps[group] = parents
        except Exception:  # pylint: disable=broad-except
            logger.warning(
                "AI-export: не удалось загрузить иерархию %s, "
                "селекторы уйдут без part_of", group, exc_info=True,
            )
            maps[group] = {}
    return maps
