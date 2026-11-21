import json
import time

import simplejson as sjson
import uuid
import logging
from typing import Any, Optional
from collections import defaultdict
import pandas as pd

import sqlalchemy as sa
from flask import Response
from sqlalchemy import column, and_, or_
from sqlalchemy.sql.elements import ColumnClause

from superset.utils import core as utils
from superset.constants import PERIOD_MAPPING_SELECTOR, SELECTOR_COLUMNS, \
    SELECTOR_DATASOURCES, FACTS_COLUMNS_MAPPING, TARGET_DATASOURCE_COLUMNS_ADV, \
    TARGET_DATASOURCE_COLUMNS_BASIC, HIER_NUM_COLUMN, CHAR_SOFT_EMPTY, \
    SOFT_CHARS_ORDER_TABLE, PRODUCT_SELECTOR_NAME, TEMP_TABLE_BATCH_SIZE, \
    TEMP_TABLE_THRESHOLD, CUSTOM_PERIOD_SEPARATOR, PRODUCT_ORDER_TABLE_NAME, \
    PRODUCT_ORDER_SELECTOR_COLUMNS, TARGET_DATASOURCE, VALID_AGG_FUNCTIONS, \
    IN_CLAUSE_BATCH_SIZE, CHAR_SOFT_NA, PERIOD_ORDER_TABLE_NAME, \
    PERIOD_ORDER_SELECTOR_COLUMNS, PERIOD_COLUMN_NAME
from superset.extensions import db
from superset.models.core import Database
from superset.connectors.sqla.models import SqlaTable
from sqlalchemy.sql.selectable import Select, CTE

from superset.superset_typing import FlaskResponse

logger = logging.getLogger(__name__)

class KorusUtils:
    @staticmethod
    def get_selectable_by_name(ds_name: str) -> tuple[Select, Database]:

        dataset: SqlaTable = db.session.query(SqlaTable).filter_by(table_name=ds_name).first()
        if not dataset:
            raise ValueError(f"Dataset '{ds_name}' not found")
        dataset.raise_for_access()

        # Fetch the dataset (checks permissions via current user)
        cols = [sa.column(c.column_name).label(c.column_name) for c in dataset.columns]
        if not dataset:
            raise ValueError("Dataset not found")

        if dataset.is_json_dataset:  # Нужно переделывать
            qo = json.loads(dataset.sql[5:])  # query_object???
            from_clause = (sa.text(f"(\n{dataset.get_query_str_extended(qo)}\n)")
                           .columns(*cols)
                           .subquery('_qs')
                           )
        elif dataset.is_virtual:
            from_clause = (sa.text(f"(\n{dataset.sql}\n)")
                           .columns(*cols)
                           .subquery('_qs')
                           )
        else:
            from_clause, _ = dataset.get_from_clause()
        qry = sa.select(*cols).select_from(from_clause)
        # logger.info(qry.__class__.__module__ + "." + qry.__class__.__name__)
        # logger.info(qry.c)
        # logger.info(qry.__class__.__module__ + "." + qry.__class__.__name__)
        # with datasource.database.get_sqla_engine_with_context() as engine:
        #     logger.info(str(qry.compile(engine, compile_kwargs={"literal_binds": True})))
        #     with engine.connect() as conn:
        #         ...
        #         result = conn.execute(qry).mappings().first()
        #         logger.info(f"Dataset '{ds_name}' columns: {result}")
        return qry, dataset.database

    @staticmethod
    def get_product_order_db() -> tuple[Database, str]:
        """Get Database and schema for product_order table via period_order dataset."""
        period_ds: SqlaTable = db.session.query(SqlaTable).filter_by(
            table_name=SELECTOR_DATASOURCES["Period"]
        ).first()
        if not period_ds:
            raise ValueError(f"Dataset '{SELECTOR_DATASOURCES['Period']}' not found")
        return period_ds.database, period_ds.schema
    
    @staticmethod
    def check_all_datasets():
        from superset.connectors.sqla.models import SqlaTable
        from superset.extensions import db
        #dss = db.session.query(SqlaTable).filter(SqlaTable.table_name == 'product2').one()
        #for ds in dss:
        #KorusHelper.get_datasource_by_name('2.2 Факторы JSON')  # ds.table_name
        res = KorusUtils.get_period_tags_by_selected_value('YTD_week', 1)
        logger.info(res)
        res = KorusUtils.get_period_tags_by_selected_value('YTD_month', 1)
        logger.info(res)
        res = KorusUtils.get_period_tags_by_selected_value('last_3_month', 1)
        logger.info(res)
        res = KorusUtils.get_period_tags_by_selected_value('last_12_week', 1)
        logger.info(res)

    @staticmethod
    def get_period_tags_by_selected_value(
        selected_value: str,
        order_id_filter: int
    ) -> list[str]:
        """
        Returns list of period tags for selected value, using order_id as a filter.

        Периоды выбираются по per_name той же функцией, что и в графиках,
        затем имена переводятся во все их per_tag.
        """
        if selected_value not in PERIOD_MAPPING_SELECTOR:
            raise ValueError(f"Unsupported period value: {selected_value}")

        period_ds: SqlaTable = db.session.query(SqlaTable).filter_by(
            table_name=SELECTOR_DATASOURCES['Period']
        ).first()
        if not period_ds:
            raise ValueError(f"Dataset '{SELECTOR_DATASOURCES['Period']}' not found")
        period_ds.raise_for_access()

        period_df = period_ds._fetch_from_physical_table(
            table_name=PERIOD_ORDER_TABLE_NAME,
            column_names=list(PERIOD_ORDER_SELECTOR_COLUMNS),
            filters={'order_id': order_id_filter},
        )
        if period_df.empty:
            return []

        per_names = period_ds.get_periods_by_selected_value(
            selected_period=selected_value,
            period_column_name=PERIOD_COLUMN_NAME.upper(),
            period_df=period_df,
        )

        name_col = PERIOD_COLUMN_NAME.upper()
        tag_col = SELECTOR_COLUMNS['Period_order'][0].upper()
        return (
            period_df.loc[period_df[name_col].isin(per_names), tag_col]
            .drop_duplicates()
            .tolist()
        )


    @staticmethod
    def _parse_period_timestamp(timestamp: str) -> pd.Timestamp:
        if timestamp is None or not timestamp:
            raise ValueError(f"Invalid timestamp received: {timestamp}")

        granularity = timestamp[0]
        year = int(timestamp[2:6])
        value = int(timestamp[7:])

        if granularity == "W":
            return pd.to_datetime(f"{year}-W{value}-1", format="%G-W%V-%u")
        if granularity in {"M", "R"}:
            return pd.Timestamp(year=year, month=value, day=1)

        raise ValueError(f"Unknown granularity: {granularity}")
    
    @staticmethod
    def get_period_tags_for_custom_period(
        selected_value: str,
        order_id_filter: int
    ) -> list[str]:
        """
        Returns list of period tags for custom period, using order_id as a filter
        """
        if CUSTOM_PERIOD_SEPARATOR not in selected_value:
            raise ValueError(f"Invalid custom period format: '{selected_value}'")

        min_per_name, max_per_name = [p.strip() for p in selected_value.split(CUSTOM_PERIOD_SEPARATOR, 1)]
        if not min_per_name or not max_per_name:
            raise ValueError(f"Invalid custom period bounds: '{selected_value}'")

        min_date = KorusUtils._parse_period_timestamp(min_per_name)
        max_date = KorusUtils._parse_period_timestamp(max_per_name)

        per_ds, per_db = KorusUtils.get_selectable_by_name(SELECTOR_DATASOURCES['Period'])
        
        qry = sa.select(per_ds.c.per_tag, per_ds.c.per_name) \
            .select_from(per_ds) \
            .where(per_ds.c.order_id == order_id_filter) \
            .order_by(per_ds.c.per_name.asc()) \
            .group_by(per_ds.c.per_tag, per_ds.c.per_name)
       
        period_list: list[str] = []
        with per_db.get_sqla_engine_with_context() as engine, engine.connect() as conn:
            for per_tag, per_name in conn.execute(qry):
                parsed_date = KorusUtils._parse_period_timestamp(per_name)
                if min_date <= parsed_date <= max_date:
                    period_list.append(per_tag)

        return period_list
    
    @staticmethod
    def get_level_name2num(
        prod_db: Database,
        rls_restriction: dict,
        prod_hier_level: int,
        schema: str = None,
    ) -> dict[str, int]:
        """
        Build a mapping of product level names to their numeric levels.

        :param prod_db: Database instance for query execution.
        :param rls_restriction: Dictionary containing rls_restriction (column + value).
        :param prod_hier_level: Product hierarchy level number to filter by hier_num.
        :param schema: ClickHouse schema name.
        :return: Dict mapping prod_level_name -> prod_level.
        """
        product_order_tbl = sa.table(PRODUCT_ORDER_TABLE_NAME)
        product_order_tbl.schema = schema

        prod_ds = sa.select(
            *[sa.column(col) for col in PRODUCT_ORDER_SELECTOR_COLUMNS]
        ).select_from(product_order_tbl).subquery("_po")

        qry = sa.select(
            sa.case(
                (prod_ds.c.prod_level == 1, prod_ds.c.prod_name),
                else_=prod_ds.c.prod_level_name
            ).label('prod_level_name'),
            prod_ds.c.prod_level
        ).distinct().select_from(prod_ds)
        colname = column(rls_restriction['column'])
        val = rls_restriction['value']
        if isinstance(val, (list, tuple, set)):
            qry = qry.where(colname.in_(val))
        else:
            qry = qry.where(colname == val)
        qry = qry.where(prod_ds.c.hier_num == prod_hier_level)

        with prod_db.get_sqla_engine_with_context() as engine, engine.connect() as conn:
            res = conn.execute(qry)
            result: dict[str, int] = {}
            for row in res:
                result[row[0]] = row[1]
            return result

    # @staticmethod
    # def get_level_name2num(
    #     prod_ds: Select,
    #     prod_db: Database,
    #     rls_restricton: dict,
    #     prod_hier_level: int,
    # ) -> dict[str, int]:
    #     qry = sa.select(
    #         sa.case(
    #             (prod_ds.c.prod_level == 1, prod_ds.c.prod_name),
    #             else_=prod_ds.c.prod_level_name
    #         ).label('prod_level_name'),
    #         prod_ds.c.prod_level
    #     ).distinct().select_from(prod_ds)
    #     colname = column(rls_restricton['column'])
    #     val = rls_restricton['value']
    #     if isinstance(val, (list, tuple, set)):
    #         qry = qry.where(colname.in_(val))
    #     else:
    #         qry = qry.where(colname == val)
    #     qry = qry.where(prod_ds.c.hier_num == prod_hier_level)

    #     with prod_db.get_sqla_engine_with_context() as engine, engine.connect() as conn:
    #         res = conn.execute(qry)
    #         return {row[0]: row[1] for row in res}

    @staticmethod
    def get_fact_meta(ext_code: str) -> Optional[dict[str, str]]:
        """
        Физическая колонка факта и правила агрегации из bi_fact_list.

        :return: None, если факт не найден или не является базовым
        """
        from superset.korus_plugin.custom_models import BiFactList

        row = (
            db.session.query(
                BiFactList.ext_code,
                BiFactList.source_data_column,
                BiFactList.aggr_per,
                BiFactList.aggr_mkt,
                BiFactList.aggr_prod,
            )
            .filter(
                BiFactList.ext_code == ext_code,
                BiFactList.fact_type == "Базовый",
            )
            .first()
        )

        if not row:
            return None

        for agg_func in (row.aggr_per, row.aggr_mkt, row.aggr_prod):
            if agg_func not in VALID_AGG_FUNCTIONS:
                raise ValueError(
                    f"Invalid aggregation function '{agg_func}' for fact '{ext_code}'"
                )

        return {
            "source_data_column": row.source_data_column or row.ext_code,
            "aggr_per": row.aggr_per,
            "aggr_mkt": row.aggr_mkt,
            "aggr_prod": row.aggr_prod,
        }

    @staticmethod
    def resolve_basic_items_to_tags(
        items: list[dict[str, Any]],
        rls_restriction: dict = None,
    ) -> dict[str, list[str]]:
        """
        Превращает описания базовых позиций («уровень + имя») в списки тегов.

        Под одной комбинацией имён может лежать несколько узлов дерева — тогда
        вернётся несколько тегов. Запрос идёт на группу «иерархия + набор
        уровней», а не на позицию.

        :param items: [{'id': str, 'hierarchy_id': int,
                        'levels': [{'level': int, 'name': str}, ...]}, ...]
        :return: {id позиции: [теги продуктов]}
        """
        result: dict[str, list[str]] = {str(item["id"]): [] for item in items}

        groups: dict[tuple, list[dict[str, Any]]] = defaultdict(list)
        for item in items:
            levels = item.get("levels") or []
            hierarchy_id = item.get("hierarchy_id")
            if not levels or not hierarchy_id:
                continue
            level_nums = tuple(sorted(int(lvl["level"]) for lvl in levels))
            groups[(hierarchy_id, level_nums)].append(item)

        if not groups:
            return result

        prod_db, schema = KorusUtils.get_product_order_db()

        for (hierarchy_id, level_nums), group_items in groups.items():
            max_level = max(level_nums)

            tc = KorusUtils.get_product_order_cte(
                rls_restriction=rls_restriction,
                prod_hier_level=hierarchy_id,
                schema=schema,
            )
            start, hier_qry = KorusUtils.get_upward_product_hierarchy_query(tc, max_level)
            flat_hier_cte: CTE = hier_qry.where(start.c.prod_level == max_level).cte("flat_hier")

            name_columns = [
                sa.func.arrayElement(
                    sa.func.splitByString("|-|", flat_hier_cte.c["pn" + str(lvl)]),
                    -1,
                ).label("n" + str(lvl))
                for lvl in level_nums
            ]
            qry = sa.select(
                *name_columns,
                flat_hier_cte.c["pt" + str(max_level)].label("prod_tag"),
            ).select_from(flat_hier_cte)

            tags_by_names: dict[tuple, list[str]] = defaultdict(list)
            with prod_db.get_sqla_engine_with_context() as engine:
                with engine.connect() as conn:
                    for row in conn.execute(qry):
                        tag = row[len(level_nums)]
                        if not tag:
                            continue
                        names_key = tuple(row[i] for i in range(len(level_nums)))
                        tags_by_names[names_key].append(tag)


            for item in group_items:
                name_by_level = {
                    int(lvl["level"]): lvl["name"]
                    for lvl in (item.get("levels") or [])
                }
                names_key = tuple(name_by_level[lvl] for lvl in level_nums)
                result[str(item["id"])] = list(
                    dict.fromkeys(tags_by_names.get(names_key, []))
                )

        return result

    @staticmethod
    def generate_product_fact_values(
        target_select: Select,
        target_db: Database,
        fact_meta: dict[str, str],
        selected_market: str,
        selected_period: list[str],
        items: list[dict[str, Any]],
        rls_restriction: dict = None,
    ) -> dict[str, Optional[float]]:
        """
        Считает значение факта для каждой позиции по явному списку тегов.

        Берём значения по всем тегам, затем схлопываем их по позициям
        в Python по правилу aggr_prod. Позиции без строк получают None.

        :param fact_meta: результат get_fact_meta
        :param items: [{'id': str, 'tags': [str, ...]}, ...]
        :return: {id позиции: значение или None}
        """
        fact_col = fact_meta["source_data_column"]
        aggr_prod = fact_meta["aggr_prod"]

        all_tags: set[str] = set()
        for item in items:
            all_tags.update(
                tag
                for tag in (item.get("tags") or [])
                if isinstance(tag, str) and tag
            )


        result: dict[str, Optional[float]] = {
            str(item["id"]): None for item in items
        }

        # Пустой период означает, что подходящих per_tag не нашлось. Без
        # этой проверки фильтр по периоду не наложился бы и мы бы просуммировали
        # продажи за всю историю.
        if not all_tags or not selected_period:
            return result

        tbl = target_select

        filters: dict[str, Any] = {"per_tag": selected_period}
        if selected_market:
            filters["mkt_tag"] = selected_market
        # Сравнение с None, а не проверка на истинность: order_id == 0 иначе
        # молча снял бы RLS-ограничение.
        if rls_restriction and rls_restriction.get("value") is not None:
            filters[rls_restriction["column"]] = rls_restriction["value"]

        def build_query(tags_chunk: list[str]) -> Select:
            qry = (
                sa.select(
                    column("prod_tag"),
                    sa.func.sum(column(fact_col)).label("value"),
                )
                .select_from(tbl)
                .where(getattr(tbl.c, "prod_tag").in_(tags_chunk))
                .group_by(column("prod_tag"))
            )
            for col, val in filters.items():
                if isinstance(val, (list, tuple, set)):
                    qry = qry.where(getattr(tbl.c, col).in_(val))
                else:
                    qry = qry.where(getattr(tbl.c, col) == val)
            logger.info(
                "SORT tags=%s filters=%s\nSQL:\n%s",
                tags_chunk, filters,
                qry.compile(compile_kwargs={"literal_binds": True}),
            )
            return qry

        # Длинный IN не влезает в max_query_size, поэтому шлём частями.
        tags_list = sorted(all_tags)
        values_by_tag: dict[str, float] = {}
        with target_db.get_sqla_engine_with_context() as engine:
            with engine.connect() as conn:
                for offset in range(0, len(tags_list), IN_CLAUSE_BATCH_SIZE):
                    chunk = tags_list[offset : offset + IN_CLAUSE_BATCH_SIZE]
                    rows = list(conn.execute(build_query(chunk)))
                    logger.info("SORT rows for chunk: %s", rows)
                    for row in rows:
                        if row[1] is not None:
                            values_by_tag[row[0]] = float(row[1])

        combine = {
            "SUM": sum,
            "MAX": max,
            "MIN": min,
            "AVG": lambda vals: sum(vals) / len(vals),
            "COUNT": len,
        }[aggr_prod]

        for item in items:
            found = [
                values_by_tag[tag]
                for tag in dict.fromkeys(item.get("tags") or [])
                if tag in values_by_tag
            ]
            if found:
                result[str(item["id"])] = round(combine(found), 2)


        return result

    @staticmethod
    def generate_raiting_product(
        rating_select: Select,
        rating_db: Database,
        column_names: list[str],
        count_product: int,
        fact: str,                        # ext_code факта или легаси 'box' | 'money' | 'kgl'
        indicator: str,                   # 'asc' | 'desc' ('best' | 'worst')
        selected_market: str,
        selected_period: list[str],
        mode: str,
        selected_options: dict[str, Any],
        rls_restriction: dict = None,
    ) -> list[dict]:
        """
        Generate product rating based on filters and sorting.

        :param rating_select: Исходный датасет для рейтинга продуктов.
        :param rating_db: database для рейтинга продуктов.
        :param mode: advanced/basic
        :param column_names: List of column names to fetch.
        :param count_product: Number of products to return.
        :param fact: Metric by which to sort ('U', 'E', 'V').
        :param indicator: Sort order ('best'|'worst').
        :param selected_market: mkt_tag value to filter.
        :param selected_period: per_tag value to filter.
        :param selected_options: Optimized description for filtering products
        :param rls_restriction: Dictionary with RLS restriction.
        :return: List of dicts for top products.
        """

        # Сохранённые динамические рейтинги присылают money/box/kgl, новые — ext_code
        ext_code = FACTS_COLUMNS_MAPPING.get(fact, fact)
        fact_meta = KorusUtils.get_fact_meta(ext_code)
        if not fact_meta:
            raise ValueError(f"Fact '{fact}' is not available for rating")
        fact_col = fact_meta["source_data_column"]
        agg_func = getattr(sa.func, fact_meta["aggr_prod"].lower())

        # # Формирование колонк для результата
        # column_names_new = ["PROD_TAG", "FULLDESC", fact_col]

        # Фильтры
        filters = {}
        if rls_restriction and isinstance(rls_restriction, dict):
            rls_column = rls_restriction.get("column")
            rls_value = rls_restriction.get("value")
            if rls_column and rls_value:
                filters[rls_column] = rls_value
        else:
            rls_column = ''
        prod_hier_level: int | None = selected_options.get('hierarhy_id', None)
        if not prod_hier_level:
            raise ValueError("Missing product hierarchy level in selected options")

        soft_chars = selected_options.get('soft_chars', {})

        filters["per_tag"] = selected_period if selected_period else []
        filters["mkt_tag"] = selected_market if selected_market else []

        # Сортировка
        ascending = indicator == "worst"
        
        # берём из rating_db
        prod_db, schema = KorusUtils.get_product_order_db()

        name2num = KorusUtils.get_level_name2num(
            prod_db=prod_db,
            rls_restriction=rls_restriction,
            prod_hier_level=prod_hier_level,
            schema=schema,
        )

        hier = selected_options.get('hierarhy', [])

        selected_levels: list[int] = [
            name2num[hie['name']]
            for hie in hier if hie['selected']
        ]

        filtered_levels: list[int] = []
        for hie in hier:
            if len(hie.get('filteredNames') or []) == 0:
                continue
            filtered_levels.append(name2num[hie['name']])
    
        # Нам достаточно исследовать до максимально большого выбранного уровня или уровня с фильтрами, если он ниже
        max_selected_level = -1
        for lvl in selected_levels + filtered_levels:
            if lvl > max_selected_level:
                max_selected_level = lvl
        prod_cte = KorusUtils.get_product_order_cte(
            rls_restriction=rls_restriction,
            prod_hier_level=prod_hier_level,
            schema=schema,
        )
        max_hier = max_selected_level
        if len(soft_chars) > 0:
            with prod_db.get_sqla_engine_with_context() as engine:
                with engine.connect() as conn:
                    max_hier = conn.execute(
                        sa.select(sa.func.max(prod_cte.c.prod_level))
                    ).scalar() or 0
        start, hier_qry = KorusUtils.get_upward_product_hierarchy_query(prod_cte, max_hier)

        if len(soft_chars) > 0:
            hier_qry = hier_qry.where(start.c.prod_level == max_hier)
        else:
            hier_qry = hier_qry.where(start.c.prod_level.between(max(filtered_levels, default=1), max_hier))

        if len(soft_chars) > 0:
            soft_tbl = sa.table(SOFT_CHARS_ORDER_TABLE, column("order_id"), column("prod_tag"),
                                column("char_name"), column("char_val_name"))
            soft_tbl.schema = schema
            leaf_key = sa.tuple_(start.c.order_id, start.c.prod_tag)

            def _soft_keys(*conds):
                qry = sa.select(soft_tbl.c.order_id, soft_tbl.c.prod_tag).where(*conds)
                if rls_restriction.get("column") and rls_restriction.get("value") is not None:
                    qry = qry.where(column(rls_restriction["column"]) == rls_restriction["value"])
                return qry

            for ch_name, ch_vals in soft_chars.items():
                if not ch_vals:
                    continue
                db_name = '' if ch_name == CHAR_SOFT_EMPTY else ch_name
                per_char: list = []
                plain_vals = [v for v in ch_vals if v != CHAR_SOFT_NA]
                if plain_vals:
                    per_char.append(leaf_key.in_(_soft_keys(
                        soft_tbl.c.char_name == db_name,
                        soft_tbl.c.char_val_name.in_(plain_vals),
                    )))
                if CHAR_SOFT_NA in ch_vals:
                    per_char.append(and_(
                        start.c.prod_tag != '',
                        leaf_key.not_in(_soft_keys(soft_tbl.c.char_name == db_name)),
                    ))
                hier_qry = hier_qry.where(or_(*per_char))

        hier_cte: CTE = hier_qry.cte('hier')
        hier_qry: Select = sa.select(hier_cte)
        for hie in selected_options['hierarhy']:
            hie_num = name2num[hie['name']]
            if hie['reversedFilter']:
                if len(hie['filteredNames']) == 0:
                    pass
                else:
                    hier_qry = hier_qry.where(
                            sa.func.arrayElement(
                                sa.func.splitByString('|-|', hier_cte.c['pn' + str(hie_num)]),
                                -1).not_in(hie['filteredNames'])
                    )
            else:
                hier_qry = hier_qry.where(
                    sa.func.arrayElement(
                        sa.func.splitByString('|-|', hier_cte.c['pn' + str(hie_num)]),
                        -1).in_(hie['filteredNames'])
                )

        flat_hier_cte = hier_qry.cte('flat_hier')

        debug_check = sa.select(flat_hier_cte).select_from(flat_hier_cte)
        with prod_db.get_sqla_engine_with_context() as dbg_engine:
            with dbg_engine.connect() as dbg_conn:
                debug_rows = list(dbg_conn.execute(debug_check))
                logger.info("RATING flat_hier rows count: %s", len(debug_rows))



        # with rating_db.get_sqla_engine_with_context() as engine:
        #     logger.info(str(qry.compile(engine,
        #                                compile_kwargs={"literal_binds": True})))
        #     raise RuntimeError('Stop')
        #     pass


        # query: sa.sql.selectable.CompoundSelect = (
        #     KorusUtils._generate_rating_product_cte_tags(
        #         mode, selected_options, rls_column, filters
        #     ).cte('prod_filter'))

        tbl = rating_select
        res_columns: list
        filter_columns: list
        if mode == 'advanced':
            unp_list: list = []
            for step_sql in range(max_hier, 0, -1):
                tpl = sa.func.tuple_(
                    getattr(flat_hier_cte.c, 'pt' + str(step_sql)),
                    getattr(flat_hier_cte.c, 'pl' + str(step_sql)),
                    getattr(flat_hier_cte.c, 'pn' + str(step_sql)),
                    getattr(flat_hier_cte.c, 'pln' + str(step_sql)),
                    # getattr(flat_hier_cte.c, 'pn' + str(step_sql)),
                )
                unp_list.append(tpl)
            unp = (
                sa.select(
                    sa.func.arrayJoin(sa.func.array(*unp_list)).label('tuple_data'),
                )
                .select_from(flat_hier_cte).cte(name='unp')
            )
            query = (
                sa.select(
                    sa.func.tupleElement(unp.c.tuple_data, 1).label('prod_tag'),
                    sa.func.tupleElement(unp.c.tuple_data, 2).label('prod_level'),
                    sa.func.tupleElement(unp.c.tuple_data, 3).label('prod_name'),
                    sa.func.tupleElement(unp.c.tuple_data, 4).label('prod_level_name'),
                ).distinct()
                .select_from(unp)
                .where(sa.func.tupleElement(unp.c.tuple_data, 2).in_(selected_levels))
            ).cte(name='prod_filter')

            res_columns = [
                column(col)
                for col in TARGET_DATASOURCE_COLUMNS_ADV['TARGET']
            ]
            filter_columns  = [
                column(col)
                for col in TARGET_DATASOURCE_COLUMNS_ADV['FILTERS']
            ]
            qry = sa.select(* res_columns) \
                .select_from(tbl) \
                .join(query, tbl.c.prod_tag == query.c.prod_tag)
            # print(qry)
            for col, val in filters.items():
                if isinstance(val, (list, tuple, set)):
                    qry = qry.where(getattr(tbl.c, col).in_(val))
                else:
                    qry = qry.where(getattr(tbl.c, col) == val)
            final_order = agg_func(column(fact_col))
            qry = qry \
                .group_by(*res_columns) \
                .order_by(
                    final_order.asc() if ascending else final_order.desc(),
                    tbl.c.prod_tag.asc(),
                ) \
                .limit(count_product)

        else:
            rating_colnames: list = []
            for lvl in selected_levels:
                rating_colnames.extend(
                    [
                        flat_hier_cte.c[f'pl{lvl}'],
                        flat_hier_cte.c[f'pln{lvl}'],
                        sa.func.arrayElement(
                            sa.func.splitByString('|-|', flat_hier_cte.c[f'pn{lvl}']),
                            -1
                        ).label(f'psn{lvl}')
                    ]
                )
            ratingcols = sa.select( *
                               rating_colnames +
                               [flat_hier_cte.c[f'pt{max_selected_level}'].label('prod_tag')]
            ).select_from(flat_hier_cte).cte('ratingcols')

            rating_colnames: list = []
            for lvl in selected_levels:
                rating_colnames.extend(
                    [
                        ratingcols.c[f'pl{lvl}'],
                        ratingcols.c[f'pln{lvl}'],
                        ratingcols.c[f'psn{lvl}'],
                    ]
                )
            qry = sa.select(
                    *rating_colnames
                ) \
                .select_from(tbl) \
                .join(ratingcols, tbl.c.prod_tag == ratingcols.c.prod_tag)
            # print(qry)
            for col, val in filters.items():
                if isinstance(val, (list, tuple, set)):
                    qry = qry.where(getattr(tbl.c, col).in_(val))
                else:
                    qry = qry.where(getattr(tbl.c, col) == val)
            final_order = agg_func(column(fact_col))
            qry = qry \
                .group_by(*rating_colnames) \
                .order_by(final_order.asc() if ascending else final_order.desc()) \
                .limit(count_product)


        result = []
        with rating_db.get_sqla_engine_with_context() as engine:
            logger.info(
                "RATING SQL:\n%s",
                qry.compile(engine, compile_kwargs={"literal_binds": True}),
            )
            # logger.info(str(qry.compile(engine,
            #                            compile_kwargs={"literal_binds": True})))
            with engine.connect() as conn:
                if mode == 'advanced':
                    res = conn.execute(qry)
                    for row in res:
                        # logger.info(row)
                        result.append({
                            "prod_tag": row[0],
                            "prod_name": row[1]
                        })
                else:
                    res = conn.execute(qry).mappings()
                    for row in res:
                        # logger.info(row)
                        row_prod: dict = {
                            "productMode": 'basic',
                            "hierarchyId": prod_hier_level,
                            "containedProducts": []
                        }
                        for lvl in selected_levels:
                            row_prod['containedProducts'].append(
                                {
                                    "level": row[f'pl{lvl}'],
                                    "type": row[f'pln{lvl}'],
                                    "name": row[f'psn{lvl}']
                                }
                            )
                        result.append(row_prod)
            # print(" RESULT ", result)
        # logger.info(result)
        return result

    @staticmethod
    def get_product2_cte(
        prod_ds: Select,
        rls_restriction: dict = None,
        prod_hier_level: int = None,
    ) -> CTE:
        filters = {}
        if rls_restriction and isinstance(rls_restriction, dict):
            rls_column = rls_restriction.get("column")
            rls_value = rls_restriction.get("value")
            if rls_column and rls_value:
                filters[rls_column] = rls_value

        if prod_hier_level:
            filters[HIER_NUM_COLUMN.lower()] = prod_hier_level

        for col, val in filters.items():
            colname = column(col)
            if isinstance(val, (list, tuple, set)):
                prod_ds = prod_ds.where(colname.in_(val))
            else:
                prod_ds = prod_ds.where(colname == val)

        return prod_ds.cte(name="src")
    
    @staticmethod
    def get_product_order_cte(
        rls_restriction: dict = None,
        prod_hier_level: int = None,
        schema: str = None,
    ) -> CTE:
        """
        Build a CTE from the product_order physical table.

        :param rls_restriction: Dictionary containing rls_restriction (column + value).
        :param prod_hier_level: Product hierarchy level number to filter by hier_num.
        :param schema: ClickHouse schema name.
        :return: CTE query over product_order table.
        """

        product_order_tbl = sa.table(PRODUCT_ORDER_TABLE_NAME)
        product_order_tbl.schema = schema

        prod_ds = sa.select(
            *[sa.column(col) for col in PRODUCT_ORDER_SELECTOR_COLUMNS]
        ).select_from(product_order_tbl)

        # Фильтры
        filters = {}
        if rls_restriction and isinstance(rls_restriction, dict):
            rls_column = rls_restriction.get("column")
            rls_value = rls_restriction.get("value")
            if rls_column and rls_value:
                filters[rls_column] = rls_value

        # Фильтруем по prod_hier_level
        if prod_hier_level:
            filters[HIER_NUM_COLUMN.lower()] = prod_hier_level

        for col, val in filters.items():
            colname = column(col)
            if isinstance(val, (list, tuple, set)):
                prod_ds = prod_ds.where(colname.in_(val))
            else:
                prod_ds = prod_ds.where(colname == val)
        tc: CTE = prod_ds.cte(name="src")

        return tc

    @staticmethod
    def get_upward_product_hierarchy_query(tc: CTE, max_hier: int) -> tuple[Any, Select]:
        steps = [tc.alias('u_0')]
        qry = steps[0]
        for i in range(1, max_hier):
            parent = tc.alias(f'u_{i}')
            qry = qry.outerjoin(parent, and_(
                parent.c.order_id == steps[-1].c.order_id,
                parent.c.prod_tag == steps[-1].c.prod_parent_tag,
            ))
            steps.append(parent)

        fields: list = []
        for lvl in range(1, max_hier + 1):
            for src_col, prefix, empty in (('prod_tag', 'pt', ''), ('prod_name', 'pn', ''),
                                           ('prod_level', 'pl', 0), ('prod_level_name', 'pln', '')):
                args: list = []
                for step in steps:
                    args.extend([step.c.prod_level == lvl, step.c[src_col]])
                fields.append(sa.func.multiIf(*args, empty).label(f'{prefix}{lvl}'))

        return steps[0], sa.select(*fields).select_from(qry)

    @staticmethod
    def get_flat_product_hierarchy_query(prod_db: Database,
                                         tc: CTE,
                                         limit_level: int = -1,
                                         soft_chars: Optional[dict[str, list[str]]] = None
                                        ) -> tuple[
                                                   int,
                                                   dict[str, list[ColumnClause]],
                                                   Select]:
        # Запрашиваем максимальный уровень иерархии
        if limit_level == -1:
            qry = sa.select([sa.func.max(column('prod_level'))]).select_from(tc)
            # применяем WHERE фильтры
            with prod_db.get_sqla_engine_with_context() as engine:
                # logger.info(str(qry.compile(engine,
                #                             compile_kwargs={"literal_binds": True})))
                with engine.connect() as conn:
                    res = conn.execute(qry)
            max_hier = res.fetchone()[0] if res else 0
        else:
            max_hier = limit_level
        # Оптимизация join'ов: создаем алиасы и строим join'ы эффективно
        # Для ClickHouse множественные outerjoin оптимальны при правильной структуре
        join_tables: dict[str, Any] = {}
        tbl_fields: list = []
        where1 = and_(True)
        clmns: dict[str, list[ColumnClause]] = {'prod_tag': [], 'prod_name': [], 'order_id': []}
        
        for sql_step in range(1, max_hier + 1):
            s_step = str(sql_step)
            a_step = 'a_' + s_step
            atc = tc.alias(a_step)
            tbl_fields = tbl_fields + [
                atc.c.prod_tag.label('pt' + s_step),
                atc.c.prod_name.label('pn' + s_step),
                atc.c.prod_level.label('pl' + s_step),
                atc.c.prod_level_name.label('pln' + s_step),
                atc.c.hier_num.label('hn' + s_step),
                atc.c.prod_parent_tag.label('ppt' + s_step),
                atc.c.order_id.label('oi' + s_step),
                atc.c.prod_display_order.label('pdo' + s_step)
            ]
            # Оптимизация: фильтруем по уровню в WHERE условии для каждого алиаса
            where1 = and_(where1,
                          or_(atc.c.prod_level == sql_step, atc.c.prod_tag == ''))
            clmns['prod_name'].append(atc.c.prod_name)
            clmns['prod_tag'].append(atc.c.prod_tag)
            clmns['order_id'].append(atc.c.order_id)
            join_tables[a_step] = atc
        
        # Строим join'ы последовательно, оптимизируя условия
        qry = join_tables['a_1']
        for sql_step in range(2, max_hier + 1):
            tbl_prev = join_tables['a_' + str(sql_step - 1)]
            tbl = join_tables['a_' + str(sql_step)]
            # Оптимизация: используем более эффективные условия join'ов
            # Порядок условий важен для ClickHouse - сначала order_id (более селективный)
            qry = qry.outerjoin(tbl, and_(
                tbl.c.order_id == tbl_prev.c.order_id,
                tbl.c.prod_parent_tag == tbl_prev.c.prod_tag
            ))
        # Временно закомментировано получение плавающих характеристик (soft chars) для ускорения
        # soft_tc: CTE
        # softchars_ds, _ = KorusUtils.get_selectable_by_name(CHARS_SELECTOR_NAME)
        # soft_tc = softchars_ds.cte(name="soft_chars_cte")
        #
        # soft_join_condition = and_(
        #     clmns['prod_tag'][max_hier - 1] == soft_tc.c.prd_tag,
        #     clmns['order_id'][max_hier - 1] == soft_tc.c.order_id,
        # )
        # has_soft_filters = (
        #     soft_chars
        #     and len(soft_chars) > 0
        #     and any(len(v) > 0 for v in soft_chars.values())
        # )
        # if has_soft_filters:
        #     qry = qry.join(soft_tc, soft_join_condition)
        # else:
        #     qry = qry.outerjoin(soft_tc, soft_join_condition)
        # tbl_fields.append(soft_tc.c.char_name.label('char_name'))
        # tbl_fields.append(soft_tc.c.char_val.label('char_val'))
        #
        # if has_soft_filters:
        #     soft_conditions: list = []
        #     for ch_name, ch_vals in soft_chars.items():
        #         if ch_name == CHAR_SOFT_EMPTY:
        #             soft_conditions.append(and_(
        #                 soft_tc.c.char_name == '',
        #                 soft_tc.c.char_val.in_(ch_vals)
        #             ))
        #         else:
        #             soft_conditions.append(and_(
        #                 soft_tc.c.char_name == ch_name,
        #                 soft_tc.c.char_val.in_(ch_vals)
        #             ))
        #     where1 = and_(where1, or_(*soft_conditions))

        hier_qry = (sa.select(*[tbl_fields]).select_from(qry)
                    .where(where1))
        return max_hier, clmns, hier_qry

    @staticmethod
    def get_available_chars(
        char_ds: Select,
        char_db: Database,
        rls_restriction: dict = None,
        prod_hier_level: int = None,
        prod_tags: list[Optional[str]] = None
    ) -> dict[str, list[str]]:
        """
        Get available product characteristics from the database.

        :param char_ds: Dataset select query for product characteristics.
        :param char_db: Database instance.
        :param rls_restriction: Dictionary containing rls_restriction.
        :param prod_hier_level: Product hierarchy level.
        :param prod_tags: List of product tags to filter by.
        :return: List of dicts for available product characteristics.
        """

        # Фильтры
        filters = {}
        if rls_restriction and isinstance(rls_restriction, dict):
            rls_column = rls_restriction.get("column")
            rls_value = rls_restriction.get("value")
            if rls_column and rls_value:
                filters[rls_column] = rls_value
        else:
            rls_column = ''

        # Фильтруем по prod_hier_level
        if prod_hier_level:
            filters[HIER_NUM_COLUMN.lower()] = prod_hier_level

        tc: CTE
        for col, val in filters.items():
            colname = column(col)
            if isinstance(val, (list, tuple, set)):
                char_ds = char_ds.where(colname.in_(val))
            else:
                char_ds = char_ds.where(colname == val)
        tc = char_ds.cte(name="src")

        # Основной селект по характеристикам
        base_select = sa.select(
            sa.cast(
                sa.case(
                    (tc.c.char_name == '', CHAR_SOFT_EMPTY),
                    else_=tc.c.char_name,
                ),
                sa.String,
            ).label('char_name'),
            sa.func.arraySort(sa.func.groupArrayDistinct(tc.c.char_val_name)).label('char_vals'),
            # Сколько из запрошенных тегов реально имеют значение этой характеристики
            sa.func.count(sa.distinct(tc.c.prod_tag)).label('prod_cnt'),
        )

        unique_tags = [t for t in set(prod_tags or []) if t is not None]
        total_tags = len(unique_tags)
        
        # Если список тегов небольшой, можно оставить IN. Иначе используем per-request staging-таблицу и JOIN.
        use_stage = total_tags > TEMP_TABLE_THRESHOLD

        stage_table_name: str | None = None

        qry = base_select
        if use_stage:
            # имя таблицы уникально для запроса
            stage_table_name = f"tmp_tags_{uuid.uuid4().hex}"
            # псевдотаблица для генерации SQL JOIN
            stage_tbl = sa.table(
                stage_table_name,
                sa.column('prod_tag'),
            )
            qry = (
                qry.select_from(
                    tc.join(
                        stage_tbl,
                        tc.c.prod_tag == stage_tbl.c.prod_tag,
                        isouter=False,
                    )
                )
            )
        else:
            if isinstance(prod_tags, (list, tuple, set)) and len(prod_tags) > 0:
                qry = qry.where(tc.c.prod_tag.in_(unique_tags))
            qry = qry.select_from(tc)

        qry = (
            qry.group_by(tc.c.char_name)
               .order_by(sa.literal_column("1"))
        )

        # Выполняем в одной сессии; при use_stage создаём таблицу, вставляем батчами по TEMP_TABLE_BATCH_SIZE, используем и удаляем
        with char_db.get_sqla_engine_with_context() as engine:
            sql_str = str(qry.compile(engine, compile_kwargs={"literal_binds": True}))
            logger.info(f"[SQL][get_available_chars] {sql_str}")


            result: dict[str, list[str]] = {}
            with engine.connect() as conn:   
                try:
                    if use_stage:
                        # Создаём per-request таблицу в памяти
                        conn.execute(sa.text(
                            f"CREATE TEMPORARY TABLE {stage_table_name} (prod_tag String) ENGINE = Memory"
                        ))

                        # Де-дупликация и батчинг
                        insert_sql = sa.text(
                            f"INSERT INTO {stage_table_name} (prod_tag) VALUES (:prod_tag)"
                        )
                        offset = 0
                        while offset < len(unique_tags):
                            chunk = unique_tags[offset: offset + TEMP_TABLE_BATCH_SIZE]
                            params = [{"prod_tag": tag} for tag in chunk]
                            if params:
                                conn.execute(insert_sql, params)
                            offset += TEMP_TABLE_BATCH_SIZE

                        # Выполняем основной запрос
                        res = conn.execute(qry)
                    else:
                        res = conn.execute(qry)

                    for row in res:
                        char_name, char_vals, prod_cnt = row[0], list(row[1]), row[2]

                        # Если у части тегов нет значения этой характеристики — даём возможность отфильтровать их через NA
                        if total_tags and prod_cnt < total_tags:
                            char_vals.append(CHAR_SOFT_NA)
                        result[char_name] = char_vals

                    # Характеристики, у которых среди выбранных тегов нет ни одной строки,
                    # в GROUP BY не попадают — добавляем их как чистый NA
                    if total_tags:
                        all_names_qry = sa.select(sa.distinct(tc.c.char_name)).select_from(tc)
                        for row in conn.execute(all_names_qry):
                            name = row[0] if row[0] != '' else CHAR_SOFT_EMPTY
                            if name not in result:
                                result[name] = [CHAR_SOFT_NA]
                finally:
                    # Удаляем per-request таблицу
                    if use_stage and stage_table_name is not None:
                        try:
                            conn.execute(sa.text(
                                    f"DROP TEMPORARY TABLE IF EXISTS {stage_table_name}"
                                ))
                        except Exception:
                            logger.warning("Не удалось удалить временную таблицу %s", stage_table_name)

            return result

    @staticmethod
    def get_product_set(
        hierarchy: list[dict[str, Any]],
        prod_hier_level: int,
        search: str,
        rls_restriction: dict[str, Any],
        what: dict[str, bool],
        soft_chars: dict[str, Any],
    ) -> dict[str, Any]:
        """
        Build a combined product dataset containing tree, filters, levels, chars and start tag.

        The method is used by the product constructor (basic and advanced modes) to obtain:
        - a tree of available products;
        - a mapping of filter headers to lists of available option names;
        - information about hierarchy levels;
        - floating characteristics (chars) and their values;
        - the default starting product tag.

        All filter option lists are returned in alphabetical order to provide a stable
        and user‑friendly UI.

        Parameters
        ----------
        hierarchy: list[dict[str, Any]]
            Product hierarchy configuration received from the client including
            selected flags and filtered names.
        prod_hier_level: int
            Current product hierarchy level.
        search: str
            Search string used for additional server‑side filtering.
        rls_restriction: dict[str, Any]
            Row level security restriction with keys ``column`` and ``value``.
        what: dict[str, bool]
            Flags indicating which parts of the result should be built
            (e.g. ``products`` and ``filters``).
        soft_chars: dict[str, Any]
            Selected soft characteristics used for additional filtering.

        Returns
        -------
        dict[str, Any]
            Dictionary with keys ``products``, ``filters``, ``levels``, ``chars``
            and ``start_tag`` ready to be JSON‑serialised.
        """
        # start_def = time.perf_counter()
        prod_db, schema = KorusUtils.get_product_order_db()
        tc: CTE = KorusUtils.get_product_order_cte(
            rls_restriction=rls_restriction,
            prod_hier_level=prod_hier_level,
            schema=schema,
        )

        # общая часть сложных запросов для продуктов и фильтров
        max_hier, clmns, hier_qry = KorusUtils.get_flat_product_hierarchy_query(
            prod_db=prod_db, tc=tc, soft_chars=soft_chars)
        # Отфильтровать лишнее
        if hierarchy:
            for lvl in range(min(len(hierarchy), max_hier)):
                if len(hierarchy[lvl]['filteredNames']) > 0 or not hierarchy[lvl][
                    'reversedFilter']:
                    expr = sa.func.arrayElement(
                        sa.func.splitByString('|-|', clmns['prod_name'][lvl]), -1)
                    if hierarchy[lvl]['reversedFilter']:
                        hier_qry = hier_qry.where(
                            expr.not_in(hierarchy[lvl]['filteredNames'])
                        )
                    else:
                        hier_qry = hier_qry.where(
                            expr.in_(hierarchy[lvl]['filteredNames'])
                        )

        hier_cte = hier_qry.cte('flat_hier')

        # Определяем флаги для построения результатов
        build_products = what['products']
        build_filters = what['filters']

        # Запрашиваем продукты
        selected_levels = []
        prod_select_cols = []
        for s, h in enumerate(hierarchy):
            if h['selected']:
                step_sql = s + 1
                selected_levels.append(step_sql)
                # Возвращаем отдельные колонки вместо JSON
                prod_select_cols.append(getattr(hier_cte.c, 'pt' + str(step_sql)).label('tag_' + str(step_sql)))
                prod_select_cols.append(getattr(hier_cte.c, 'pn' + str(step_sql)).label('name_' + str(step_sql)))
                prod_select_cols.append(getattr(hier_cte.c, 'pln' + str(step_sql)).label('hier_' + str(step_sql)))
        queries = []
        # Создаем подзапрос с сортировкой, затем применяем DISTINCT во внешнем запросе
        # Это необходимо для ClickHouse, который требует, чтобы колонки ORDER BY были в SELECT при использовании DISTINCT
        qry_prod_inner = sa.select(*prod_select_cols).select_from(hier_cte)
        # Добавляем сортировку по display_order всех выбранных уровней во внутренний запрос
        if selected_levels:
            order_by_cols = [getattr(hier_cte.c, 'pdo' + str(level)) for level in selected_levels]
            if order_by_cols:
                qry_prod_inner = qry_prod_inner.order_by(*order_by_cols)
        # Создаем CTE из внутреннего запроса
        sorted_cte = qry_prod_inner.cte('sorted_products')
        # Внешний запрос применяет DISTINCT ко всем колонкам уровня
        # Добавляем флаг типа для различения products и start_tag
        # Временно убрали char_name и char_val (soft chars закомментированы)
        distinct_cols = [sa.literal_column("'p'", sa.String).label('row_type')]
        for level in selected_levels:
            distinct_cols.append(getattr(sorted_cte.c, 'tag_' + str(level)))
            distinct_cols.append(getattr(sorted_cte.c, 'name_' + str(level)))
            distinct_cols.append(getattr(sorted_cte.c, 'hier_' + str(level)))
        # Временно закомментировано: char_name и char_val не нужны без soft chars
        # distinct_cols.extend([
        #     sa.null().label('char_name'),
        #     sa.null().label('char_val')
        # ])
        qry_prod = sa.select(*distinct_cols).distinct().select_from(sorted_cte)
        
        # Создаем запрос для start_tag с тем же количеством колонок (добавляем NULL для остальных уровней)
        start_tag_cols = [sa.literal_column("'s'", sa.String).label('row_type')]
        start_tag_cols.extend([
            hier_cte.c.pt1.label('tag_1'),
            hier_cte.c.pn1.label('name_1'),
            hier_cte.c.pln1.label('hier_1')
        ])
        # Добавляем NULL для остальных уровней, если они есть
        for level in selected_levels[1:]:
            start_tag_cols.extend([
                sa.null().label('tag_' + str(level)),
                sa.null().label('name_' + str(level)),
                sa.null().label('hier_' + str(level))
            ])
        # Временно закомментировано: char_name и char_val не нужны без soft chars
        # start_tag_cols.extend([
        #     sa.null().label('char_name'),
        #     sa.null().label('char_val')
        # ])
        qry_start_tag = sa.select(*start_tag_cols).select_from(hier_cte).limit(1)
        
        # Временно закомментировано получение плавающих характеристик (soft chars) для ускорения
        # # Создаем запрос для chars с NULL для всех колонок продуктов
        # chars_cols = [sa.literal_column("'c'", sa.String).label('row_type')]
        # # Добавляем NULL для всех уровней продуктов
        # for level in selected_levels:
        #     chars_cols.extend([
        #         sa.null().label('tag_' + str(level)),
        #         sa.null().label('name_' + str(level)),
        #         sa.null().label('hier_' + str(level))
        #     ])
        # # Добавляем реальные char_name и char_val
        # chars_cols.extend([
        #     hier_cte.c.char_name.label('char_name'),
        #     hier_cte.c.char_val.label('char_val')
        # ])
        # qry_chars = (
        #     sa.select(*chars_cols)
        #     .distinct()
        #     .select_from(hier_cte)
        # )
        
        # Объединяем все через UNION ALL (один round-trip к БД)
        # Временно убрали qry_chars для ускорения
        queries = [qry_prod, qry_start_tag]
        qry = sa.union_all(*queries)
        
        # Создаем отдельный запрос для фильтров с сортировкой в SQL (если нужно)
        qry_filters = None
        if build_filters and selected_levels:
            filter_select_cols = []
            for level in selected_levels:
                hier_col = getattr(hier_cte.c, 'pln' + str(level))
                name_col = getattr(hier_cte.c, 'pn' + str(level))
                # Извлекаем последнюю часть имени через splitByString
                name_part = sa.func.arrayElement(
                    sa.func.splitByString('|-|', name_col),
                    -1
                )
                filter_select_cols.extend([
                    hier_col.label('hier_' + str(level)),
                    name_part.label('name_' + str(level))
                ])
            
            if filter_select_cols:
                qry_filters_inner = sa.select(*filter_select_cols).select_from(hier_cte).distinct()
                # Группируем и сортируем в SQL
                filter_group_cols = []
                filter_order_cols = []
                for level in selected_levels:
                    hier_col = getattr(qry_filters_inner.c, 'hier_' + str(level))
                    name_col = getattr(qry_filters_inner.c, 'name_' + str(level))
                    filter_group_cols.extend([hier_col, name_col])
                    filter_order_cols.extend([
                        hier_col,
                        sa.func.lower(name_col)
                    ])
                qry_filters = (
                    sa.select(*filter_group_cols)
                    .group_by(*filter_group_cols)
                    .order_by(*filter_order_cols)
                    .select_from(qry_filters_inner)
                )
        # with (prod_db.get_sqla_engine_with_context() as engine):
        #     sql = str(qry.compile(engine, compile_kwargs={"literal_binds": True}))
        #     logger.info(sql)
        # raise RuntimeError('Stop')
        # выполняем запрос
        end_query = time.perf_counter()

        result: dict[str, Any] = {
            'filters': defaultdict(set) if build_filters else None,
            'products': defaultdict(dict) if build_products else None,
            'levels': None,
            'chars': defaultdict(list),
            'start_tag': None
        }

        with (prod_db.get_sqla_engine_with_context() as engine):
            with engine.connect() as conn:
                # Выполняем отдельный запрос для фильтров с сортировкой в SQL (если нужно)
                filters_start = time.perf_counter()
                if qry_filters is not None:
                    filters_resultset = conn.execute(qry_filters).mappings()
                    filters_rows_count = 0
                    for row in filters_resultset:
                        filters_rows_count += 1
                        for level in selected_levels:
                            hier_name = row.get(f'hier_{level}')
                            name_part = row.get(f'name_{level}')
                            if hier_name and name_part:
                                result['filters'][hier_name].add(name_part)
                    filters_end = time.perf_counter()
                else:
                    filters_end = filters_start
                
                # Выполняем объединенный запрос для products, start_tag и chars (один round-trip)
                main_query_start = time.perf_counter()
                resultset = conn.execute(qry).mappings()
                # sql = str(qry.compile(engine, compile_kwargs={"literal_binds": True}))
                # logger.info(sql)
                # raise RuntimeError('Stop')
                main_query_end = time.perf_counter()

                levels_ordered = None  # will be set once
                last_level = 0
                products_rows_count = 0
                start_tag_rows_count = 0
                chars_rows_count = 0
                processing_start = time.perf_counter()
                row_access_time = 0.0
                tree_building_time = 0.0

                for row in resultset:
                    row_type = row.get('row_type')
                    
                    # Обрабатываем start_tag
                    if row_type == 's':
                        start_tag_rows_count += 1
                        result['start_tag'] = {"tag": row.get('tag_1', ''), "name": row.get('name_1', '')}
                        continue
                    
                    # Временно закомментировано: обработка плавающих характеристик (soft chars)
                    # elif row_type == 'c':
                    #     chars_rows_count += 1
                    #     char_name = row.get('char_name', '')
                    #     name = CHAR_SOFT_EMPTY if char_name == '' else char_name
                    #     char_val = row.get('char_val')
                    #     if char_val is not None:
                    #         result['chars'][name].append(char_val)
                    #     continue
                    
                    # Обрабатываем products
                    elif row_type == 'p':
                        products_rows_count += 1
                        row_access_start = time.perf_counter()
                        
                        # First time we see a product row → extract levels once
                        if levels_ordered is None:
                            # Используем selected_levels напрямую, так как мы знаем какие уровни выбраны
                            levels_ordered = selected_levels.copy()
                            # Создаем структуру levels для результата
                            result['levels'] = [
                                {'#': str(level), 'n': row.get(f'hier_{level}', '')}
                                for level in levels_ordered
                            ]
                            last_level = len(levels_ordered) - 1

                        current_prod_node = result['products'] if build_products else None
                        row_access_end = time.perf_counter()
                        row_access_time += (row_access_end - row_access_start)

                        tree_start = time.perf_counter()
                        for idx, level in enumerate(levels_ordered):
                            tag = row.get(f'tag_{level}')
                            name_full = row.get(f'name_{level}')
                            hier_name = row.get(f'hier_{level}')

                            if not tag or not name_full:
                                continue

                            # === Products tree (fast path building) ===
                            if build_products:
                                # Look for existing child with same tag
                                if tag not in current_prod_node:
                                    if idx == last_level:
                                        elem = {'n': name_full}
                                    else:
                                        elem = {'n': name_full, 'c': defaultdict(dict)}
                                    current_prod_node[tag] = elem
                                else:
                                    elem = current_prod_node[tag]
                                # Move down for next level
                                if idx < last_level:
                                    current_prod_node =elem['c']
                                # else: leaf → no children
                        tree_end = time.perf_counter()
                        tree_building_time += (tree_end - tree_start)

                        # End of 'p' row processing
                        #logger.info('current_prod_node:\n%s\n', current_prod_node)
                
                processing_end = time.perf_counter()

        try:
            # Фильтры уже отсортированы в SQL, просто конвертируем set в list
            filters_convert_start = time.perf_counter()
            if build_filters and result['filters'] is not None:
                result['filters'] = {
                    header: list(options)
                    for header, options in result['filters'].items()
                }
            filters_convert_end = time.perf_counter()
            
            return result
        finally:
            end_total = time.perf_counter()
            # Итоговая статистика производительности (закомментировано, раскомментировать при необходимости)
            # total_time = end_total - start_def
            # sql_build_time = end_query - start_def
            # sql_exec_time = main_query_end - main_query_start if 'main_query_end' in locals() and 'main_query_start' in locals() else 0
            # python_time = processing_end - processing_start if 'processing_end' in locals() and 'processing_start' in locals() else 0
            # p_count = products_rows_count if 'products_rows_count' in locals() else 0
            # c_count = chars_rows_count if 'chars_rows_count' in locals() else 0
            # logger.info(f"[PERF] product_set: total={total_time:.3f}s | sql_build={sql_build_time:.3f}s | sql_exec={sql_exec_time:.3f}s | python={python_time:.3f}s | rows={p_count}+{c_count}")
            # logger.info("RESULT: \n%s\n-1-1-1-1", result['filters'])


    @staticmethod
    def json_response(obj: Any, status: int = 200) -> FlaskResponse:
        return Response(
            sjson.dumps(
                obj, default=utils.json_int_dttm_ser, ignore_nan=True,
                ensure_ascii=False
            ),
            status=status,
            mimetype="application/json",
        )
