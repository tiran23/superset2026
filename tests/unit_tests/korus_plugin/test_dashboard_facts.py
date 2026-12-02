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
from __future__ import annotations

import contextlib
import importlib.util
import json
import sys
import types
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

from sqlalchemy import (
    Boolean,
    Column,
    ForeignKey,
    Integer,
    String,
    Table,
    Text,
    create_engine,
    event,
)
from sqlalchemy.orm import declarative_base, relationship, sessionmaker

REPO_ROOT = Path(__file__).resolve().parents[3]


def _load_module_from_path(name: str, rel_path: str):
    spec = importlib.util.spec_from_file_location(name, REPO_ROOT / rel_path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


dashboard_facts = _load_module_from_path(
    "superset_korus_dashboard_facts_under_test",
    "superset/korus_plugin/dashboard_facts.py",
)


@contextlib.contextmanager
def _patched_sys_modules(overrides: dict[str, types.ModuleType]):
    saved = {name: sys.modules.get(name) for name in overrides}
    try:
        sys.modules.update(overrides)
        yield
    finally:
        for name, prev in saved.items():
            if prev is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = prev


def test_only_build_dashboard_facts_index_is_public():
    public_callables = [
        name
        for name, obj in vars(dashboard_facts).items()
        if not name.startswith("_")
        and callable(obj)
        and getattr(obj, "__module__", None) == dashboard_facts.__name__
    ]
    assert public_callables == ["build_dashboard_facts_index"]


def test_build_dashboard_facts_index_resolves_swaps_deps_filters_and_folder_order():
    facts = [
        {
            "ext_code": "V",
            "sdesc_ru": "Tech V",
            "calc_rule_ecode": "",
            "calc_rule_sql_parsed": "V",
            "fact_type": "Базовый",
        },
        {
            "ext_code": "V_CUR",
            "sdesc_ru": "Sales Cur",
            "calc_rule_ecode": "V",
            "calc_rule_sql_parsed": "V_CUR",
            "fact_type": "Базовый",
        },
        {
            "ext_code": "V_SHARE",
            "sdesc_ru": "Share",
            "calc_rule_ecode": "V_CUR / V_CUR_TM",
            "calc_rule_sql_parsed": "V_CUR",
            "fact_type": "Производный",
        },
        {
            "ext_code": "EFF_SCORE",
            "sdesc_ru": "Efficiency",
            "calc_rule_ecode": "V_CUR",
            "calc_rule_sql_parsed": "V_CUR",
            "fact_type": "Производный",
        },
        {
            "ext_code": "V_SHARE_TM",
            "sdesc_ru": "Share TM",
            "calc_rule_ecode": "V_SHARE",
            "calc_rule_sql_parsed": "V_CUR",
            "fact_type": "Производный",
        },
    ]
    dashboards = [
        {
            "id": 10,
            "json_metadata": {
                "selector_configuration": [
                    {
                        "type_selector": "Facts",
                        "chartSwaps": [
                            {
                                "uuid": "u-1",
                                "swaps": [
                                    {
                                        "formDataName": "metrics",
                                        "defaultValue": {
                                            "id": 1,
                                            "columnName": "V_SHARE",
                                        },
                                        "swapValues": [
                                            {"id": 2, "columnName": "EFF_SCORE"},
                                            {"id": 3, "columnName": "V_SHARE_TM"},
                                        ],
                                    }
                                ],
                            }
                        ],
                    }
                ]
            },
            "slices": [{"slice_id": 101, "metrics": ["V_SHARE"]}],
            "chart_uuids": {"u-1": 101},
        },
        {
            "id": 11,
            "json_metadata": {},
            "slices": [{"slice_id": 102, "metrics": ["UNKNOWN_METRIC"]}],
            "chart_uuids": {},
        },
    ]
    folders = [{"id": 1, "parent_id": None, "name": "Sales", "display_order": 1}]
    folder_links = [
        {"ext_code": "V_SHARE", "id_folder": 1, "display_order": 1},
        {"ext_code": "V_CUR", "id_folder": 1, "display_order": 2},
    ]

    result = dashboard_facts.build_dashboard_facts_index(
        dashboards=dashboards,
        facts=facts,
        order_facts=facts,
        folder_codes={"V_SHARE", "V_CUR", "V_SHARE_TM"},
        folders=folders,
        folder_links=folder_links,
    )

    assert [f["ext_code"] for f in result["facts"]] == ["V_SHARE", "V_CUR", "EFF_SCORE"]
    assert result["dashboards"] == [
        {"id": 10, "facts": ["EFF_SCORE", "V_CUR", "V_SHARE"]}
    ]


def test_build_dashboard_facts_index_group_and_single_swaps_malformed_meta_and_folders():
    facts = [
        {
            "ext_code": "A_BASE",
            "sdesc_ru": "База А",
            "calc_rule_ecode": "",
            "calc_rule_sql_parsed": "A_BASE",
            "fact_type": "Базовый",
        },
        {
            "ext_code": "B_BASE",
            "sdesc_ru": "База Б",
            "calc_rule_ecode": "",
            "calc_rule_sql_parsed": "B_BASE",
            "fact_type": "Базовый",
        },
        {
            "ext_code": "C_METRIC",
            "sdesc_ru": "Метрика В",
            "calc_rule_ecode": "A_BASE",
            "calc_rule_sql_parsed": "A_BASE",
            "fact_type": "Производный",
        },
        {
            "ext_code": "D_METRIC",
            "sdesc_ru": "Метрика Г",
            "calc_rule_ecode": "B_BASE",
            "calc_rule_sql_parsed": "B_BASE",
            "fact_type": "Производный",
        },
    ]
    dashboards = [
        {
            "id": 20,
            "json_metadata": json.dumps(
                {
                    "selector_configuration": [
                        {
                            "type_selector": "Facts",
                            "chartSwaps": [
                                {
                                    "sliceId": 201,
                                    "swaps": [
                                        {
                                            "formDataName": "metric",
                                            "defaultValue": {
                                                "id": 1,
                                                "columnName": "A_BASE",
                                            },
                                            "swapValues": [
                                                {"id": 2, "columnName": "C_METRIC"}
                                            ],
                                        },
                                        {
                                            "formDataName": "metrics",
                                            "group": True,
                                            "defaultValue": {
                                                "id": "g1",
                                                "groupName": "Базовая группа",
                                                "swapCols": [
                                                    {
                                                        "id": 1,
                                                        "columnName": "A_BASE",
                                                    }
                                                ],
                                            },
                                            "swapValues": [
                                                {
                                                    "id": "g2",
                                                    "groupName": "Альтернативная группа",
                                                    "swapCols": [
                                                        {
                                                            "id": 2,
                                                            "columnName": "D_METRIC",
                                                        }
                                                    ],
                                                }
                                            ],
                                        },
                                    ],
                                }
                            ],
                        }
                    ]
                }
            ),
            "slices": [
                {
                    "slice_id": 201,
                    "metric": {
                        "expressionType": "SIMPLE",
                        "column": {"column_name": "A_BASE"},
                        "aggregate": "SUM",
                    },
                    "metrics": ["A_BASE"],
                }
            ],
            "chart_uuids": {},
        },
        {
            "id": 21,
            "json_metadata": "{invalid json",
            "slices": [{"slice_id": 202, "metrics": ["B_BASE"]}],
            "chart_uuids": {},
        },
    ]
    folders = [
        {"id": 10, "parent_id": None, "name": "10. Вторая", "display_order": 2},
        {"id": 2, "parent_id": None, "name": "2. Первая", "display_order": 1},
        {"id": 3, "parent_id": 2, "name": "Подпапка", "display_order": 1},
    ]
    folder_links = [
        {"ext_code": "D_METRIC", "id_folder": 10, "display_order": 1},
        {"ext_code": "C_METRIC", "id_folder": 3, "display_order": 1},
        {"ext_code": "B_BASE", "id_folder": 2, "display_order": 2},
        {"ext_code": "A_BASE", "id_folder": 2, "display_order": 1},
    ]

    result = dashboard_facts.build_dashboard_facts_index(
        dashboards=dashboards,
        facts=facts,
        order_facts=facts,
        folder_codes={"A_BASE", "B_BASE", "C_METRIC", "D_METRIC"},
        folders=folders,
        folder_links=folder_links,
    )

    assert [f["ext_code"] for f in result["facts"]] == [
        "A_BASE",
        "B_BASE",
        "C_METRIC",
        "D_METRIC",
    ]
    assert result["dashboards"] == [
        {"id": 20, "facts": ["A_BASE", "B_BASE", "C_METRIC", "D_METRIC"]},
        {"id": 21, "facts": ["B_BASE"]},
    ]


def _make_db_facts_repo_env(fake_cache):
    fake_extensions = types.ModuleType("superset.extensions")
    fake_extensions.cache_manager = SimpleNamespace(cache=fake_cache)
    fake_extensions.db = SimpleNamespace(session=MagicMock())

    fake_models_core = types.ModuleType("superset.models.core")
    fake_models_core.Database = object
    fake_utils_core = types.ModuleType("superset.utils.core")
    fake_utils_core.get_database_by_name = MagicMock(return_value=1)

    return {
        "superset": types.ModuleType("superset"),
        "superset.extensions": fake_extensions,
        "superset.models": types.ModuleType("superset.models"),
        "superset.models.core": fake_models_core,
        "superset.utils": types.ModuleType("superset.utils"),
        "superset.utils.core": fake_utils_core,
    }


def _attach_fake_ch(repo, rows: list[dict[str, str]]):
    fake_conn = MagicMock()
    fake_conn.execute.return_value.mappings.return_value = rows
    fake_engine = MagicMock()
    fake_engine.connect.return_value.__enter__.return_value = fake_conn
    fake_db = MagicMock()
    fake_db.get_sqla_engine_with_context.return_value.__enter__.return_value = (
        fake_engine
    )
    repo._get_database = MagicMock(return_value=fake_db)
    return fake_conn


def test_db_facts_repository_caches_ext_codes_empty_and_isolates_keys_and_copies():
    store: dict[str, list[str]] = {}

    class FakeCache:
        def __init__(self):
            self.gets = 0
            self.sets = 0
            self.timeouts: list[int] = []

        def get(self, key: str):
            self.gets += 1
            return store.get(key)

        def set(self, key: str, value, timeout: int = 0):
            self.sets += 1
            self.timeouts.append(timeout)
            store[key] = value

    fake_cache = FakeCache()
    with _patched_sys_modules(_make_db_facts_repo_env(fake_cache)):
        mod = _load_module_from_path(
            "superset_db_facts_repo_under_test",
            "superset/bi_facts/services/db_facts_repository.py",
        )
        repo1 = mod.DbFactsRepository("ch_conn", "dwh", "order", "db_facts")
        conn1 = _attach_fake_ch(repo1, [{"ext_code": "V_CUR"}, {"ext_code": "U_CUR"}])

        first = repo1.get_ext_codes_by_order_id(42)
        first.append("MUTATED")
        second = repo1.get_ext_codes_by_order_id(42)

        assert second == ["V_CUR", "U_CUR"]
        assert repo1._get_database.call_count == 1
        assert conn1.execute.call_count == 1

        # Empty list is also cached so ClickHouse is not queried again
        repo_empty = mod.DbFactsRepository("ch_conn", "dwh", "order", "db_facts")
        conn_empty = _attach_fake_ch(repo_empty, [])
        assert repo_empty.get_ext_codes_by_order_id(99) == []
        assert repo_empty.get_ext_codes_by_order_id(99) == []
        assert conn_empty.execute.call_count == 1

        # Different schema/connection uses a distinct cache key
        repo2 = mod.DbFactsRepository("ch_conn", "dwh_staging", "order", "db_facts")
        conn2 = _attach_fake_ch(repo2, [{"ext_code": "OTHER_FACT"}])
        assert repo2.get_ext_codes_by_order_id(42) == ["OTHER_FACT"]
        assert conn2.execute.call_count == 1
        assert len(store) == 3
        assert fake_cache.timeouts == [300, 300, 300]


def test_build_dashboard_facts_index_swap_id_edge_cases_customize_and_dirty_folders():
    facts = [
        {
            "ext_code": "A_BASE",
            "sdesc_ru": "А " + ("9" * 4500),
            "calc_rule_ecode": "",
            "calc_rule_sql_parsed": "A_BASE",
            "fact_type": "Базовый",
        },
        {
            "ext_code": "B_BASE",
            "sdesc_ru": 12345,
            "calc_rule_ecode": "",
            "calc_rule_sql_parsed": "B_BASE",
            "fact_type": "Базовый",
        },
        {
            "ext_code": "C_UNAVAIL",
            "sdesc_ru": "Недоступный",
            "calc_rule_ecode": "MISSING_BASE",
            "calc_rule_sql_parsed": "MISSING_BASE",
            "fact_type": "Производный",
        },
    ]
    # 1) id=True must not collide with id=1; 2) canCustomize restricts to customizedSwapIds;
    # 3) defaultValue with id=0 still triggers fallback.
    dashboards = [
        {
            "id": 30,
            "json_metadata": {
                "selector_configuration": [
                    {
                        "type_selector": "Facts",
                        "chartSwaps": [
                            {
                                "sliceId": 301,
                                "swaps": [
                                    {
                                        "formDataName": "metrics",
                                        "canCustomize": True,
                                        "customizedSwapIds": [1],
                                        "defaultValue": {
                                            "id": 1,
                                            "columnName": "A_BASE",
                                        },
                                        "swapValues": [
                                            {"id": True, "columnName": "C_UNAVAIL"},
                                            {"id": 2, "columnName": "B_BASE"},
                                        ],
                                    }
                                ],
                            }
                        ],
                    }
                ]
            },
            "slices": [{"slice_id": 301, "metrics": ["A_BASE"]}],
            "chart_uuids": {},
        },
        {
            "id": 31,
            "json_metadata": {
                "selector_configuration": [
                    {
                        "type_selector": "Facts",
                        "chartSwaps": [
                            {
                                "sliceId": 302,
                                "swaps": [
                                    {
                                        "formDataName": "metrics",
                                        "defaultValue": {
                                            "id": 0,
                                            "columnName": "A_BASE",
                                        },
                                        "swapValues": [],
                                    }
                                ],
                            }
                        ],
                    }
                ]
            },
            "slices": [{"slice_id": 302, "metrics": []}],
            "chart_uuids": {},
        },
    ]
    # Deep 1200-level chain + id=None/parent_id=None + mixed str/int display_order + null ext_code
    folders = [{"id": None, "parent_id": None, "name": "Bad", "display_order": 0}]
    folders.append({"id": 1, "parent_id": None, "name": "Root", "display_order": "2"})
    folders.extend(
        {
            "id": i,
            "parent_id": i - 1,
            "name": f"Deep {i}",
            "display_order": i,
        }
        for i in range(2, 1205)
    )
    folder_links = [
        {"ext_code": None, "id_folder": 1, "display_order": 1},
        {"ext_code": "A_BASE", "id_folder": 1204, "display_order": 1},
        {"ext_code": "B_BASE", "id_folder": 1, "display_order": "a"},
    ]

    result = dashboard_facts.build_dashboard_facts_index(
        dashboards=dashboards,
        facts=facts,
        order_facts=[facts[0], facts[1]],
        folder_codes={"A_BASE", "B_BASE", "C_UNAVAIL"},
        folders=folders,
        folder_links=folder_links,
    )
    assert result["dashboards"] == [
        {"id": 30, "facts": ["A_BASE"]},
        {"id": 31, "facts": ["A_BASE"]},
    ]
    assert [f["ext_code"] for f in result["facts"]] == ["A_BASE"]


def test_db_facts_repository_cache_errors_fall_back_gracefully():
    class FailingCache:
        def get(self, key: str):
            raise RuntimeError("redis get down")

        def set(self, key: str, value, timeout: int = 0):
            raise RuntimeError("redis set down")

    with _patched_sys_modules(_make_db_facts_repo_env(FailingCache())):
        mod = _load_module_from_path(
            "superset_db_facts_repo_err_under_test",
            "superset/bi_facts/services/db_facts_repository.py",
        )
        repo = mod.DbFactsRepository("ch_conn", "dwh", "order", "db_facts")
        conn = _attach_fake_ch(repo, [{"ext_code": "V_CUR"}])

        assert repo.get_ext_codes_by_order_id(7) == ["V_CUR"]
        assert conn.execute.call_count == 1

    # Corrupted non-list Redis values (str / dict) must be ignored and fall back to ClickHouse
    for bad_value in ("V_CUR", {"ext_code": "V_CUR"}):
        corrupted_cache = SimpleNamespace(
            get=MagicMock(return_value=bad_value),
            set=MagicMock(),
        )
        with _patched_sys_modules(_make_db_facts_repo_env(corrupted_cache)):
            mod = _load_module_from_path(
                "superset_db_facts_repo_corrupt_under_test",
                "superset/bi_facts/services/db_facts_repository.py",
            )
            repo = mod.DbFactsRepository("ch_conn", "dwh", "order", "db_facts")
            conn = _attach_fake_ch(repo, [{"ext_code": "REAL_V"}])
            assert repo.get_ext_codes_by_order_id(7) == ["REAL_V"]
            assert conn.execute.call_count == 1


def test_bi_fact_repository_reuses_preloaded_all_facts():
    fake_constants = types.ModuleType("superset.constants")
    fake_constants.FACT_TYPE_MAPPING = {"BASIC": "Базовый", "ADVANCED": "Производный"}
    fake_extensions = types.ModuleType("superset.extensions")
    fake_extensions.db = SimpleNamespace(session=MagicMock())
    fake_custom_models = types.ModuleType("superset.korus_plugin.custom_models")
    fake_custom_models.BiFactList = object
    fake_exc = types.ModuleType("superset.bi_facts.exceptions")
    fake_exc.InvalidFilterValueError = ValueError

    overrides = {
        "superset": types.ModuleType("superset"),
        "superset.constants": fake_constants,
        "superset.extensions": fake_extensions,
        "superset.korus_plugin": types.ModuleType("superset.korus_plugin"),
        "superset.korus_plugin.custom_models": fake_custom_models,
        "superset.bi_facts": types.ModuleType("superset.bi_facts"),
        "superset.bi_facts.exceptions": fake_exc,
    }
    with _patched_sys_modules(overrides):
        mod = _load_module_from_path(
            "superset_bi_fact_repo_under_test",
            "superset/bi_facts/services/bi_fact_repository.py",
        )
        repo = mod.BiFactRepository(session=MagicMock())
        repo.get_all = MagicMock(side_effect=AssertionError("must not query DB twice"))

        preloaded = [
            SimpleNamespace(
                ext_code="V_CUR",
                fact_type="Базовый",
                source_data_column="V",
                calc_rule_sql="V",
                calc_rule_sql_parsed="SUM(V)",
            ),
            SimpleNamespace(
                ext_code="U_CUR",
                fact_type="Базовый",
                source_data_column="U",
                calc_rule_sql="U",
                calc_rule_sql_parsed="SUM(U)",
            ),
        ]
        matched = repo.get_by_calc_rule_contains_any(["V"], all_facts=preloaded)
        assert [f.ext_code for f in matched] == ["V_CUR"]
        assert repo.get_all.call_count == 0


class _EndpointHarness:
    """Loads real BooksRestApi.get_dashboard_facts backed by in-memory SQLite."""

    def __init__(self):
        self.Base = declarative_base()
        self.engine = create_engine("sqlite:///:memory:")
        self.executed_sql: list[str] = []
        event.listen(self.engine, "before_cursor_execute", self._record_sql)

        Base = self.Base
        self.assoc_user_company = Table(
            "lnk_user_company",
            Base.metadata,
            Column("id_user", Integer, primary_key=True),
            Column("id_company", Integer, primary_key=True),
        )
        self.assoc_dashboard_order = Table(
            "lnk_dashboard_orders",
            Base.metadata,
            Column("id_dashboard", Integer, primary_key=True),
            Column("id_order", Integer, primary_key=True),
        )
        self.assoc_chapter_order = Table(
            "lnk_chapter_order",
            Base.metadata,
            Column("id_chapter", Integer, primary_key=True),
            Column("id_order", Integer, primary_key=True),
            Column("enabled", Boolean, nullable=True),
        )
        self.lnk_chapter_dashboard = Table(
            "lnk_chapter_dashboard",
            Base.metadata,
            Column("id_chapter", Integer, primary_key=True),
            Column("id_dashboard", Integer, primary_key=True),
        )
        self.assoc_role_chapter = Table(
            "lnk_role_chapter",
            Base.metadata,
            Column("id_role", Integer, primary_key=True),
            Column("id_chapter", Integer, primary_key=True),
        )
        self.assoc_role_company = Table(
            "lnk_role_company",
            Base.metadata,
            Column("id_role", Integer, primary_key=True),
            Column("id_company", Integer, primary_key=True),
        )
        dashboard_slices = Table(
            "dashboard_slices",
            Base.metadata,
            Column("dashboard_id", Integer, ForeignKey("dashboards.id"), primary_key=True),
            Column("slice_id", Integer, ForeignKey("slices.id"), primary_key=True),
        )

        class SqlaTable(Base):
            __tablename__ = "tables"
            id = Column(Integer, primary_key=True)
            table_name = Column(String)

        class Slice(Base):
            __tablename__ = "slices"
            id = Column(Integer, primary_key=True)
            uuid = Column(String)
            params = Column(Text)
            datasource_id = Column(Integer, ForeignKey("tables.id"), nullable=True)
            table = relationship(SqlaTable, lazy="subquery")

        class Dashboard(Base):
            __tablename__ = "dashboards"
            id = Column(Integer, primary_key=True)
            dashboard_title = Column(String)
            slug = Column(String)
            published = Column(Boolean, default=True)
            json_metadata = Column(Text, default="{}")
            slices = relationship(Slice, secondary=dashboard_slices)

        class Order(Base):
            __tablename__ = "orders"
            id = Column(Integer, primary_key=True)
            name = Column(String)
            is_actual = Column(Boolean, nullable=False)
            id_company = Column(Integer, nullable=True)

        class ExtIntUser(Base):
            __tablename__ = "ext_int_users"
            id = Column(Integer, primary_key=True)
            is_external = Column(Boolean)

        class BiFactList(Base):
            __tablename__ = "bi_fact_list"
            ext_code = Column(String, primary_key=True)
            sdesc_ru = Column(Text, nullable=True)
            calc_rule_ecode = Column(Text, nullable=True)
            calc_rule_sql = Column(Text, nullable=True)
            calc_rule_sql_parsed = Column(Text, nullable=True)
            fact_type = Column(String, nullable=True)
            source_data_column = Column(String, nullable=True)

        class FactFolder(Base):
            __tablename__ = "fact_folders"
            id = Column(Integer, primary_key=True)
            parent_id = Column(Integer, nullable=True)
            name = Column(String)
            display_order = Column(Integer, default=0)

        class FactFolderLink(Base):
            __tablename__ = "fact_folder_links"
            ext_code = Column(String, primary_key=True)
            id_folder = Column(Integer, primary_key=True)
            display_order = Column(Integer, default=0)

        self.SqlaTable = SqlaTable
        self.Slice = Slice
        self.Dashboard = Dashboard
        self.Order = Order
        self.ExtIntUser = ExtIntUser
        self.BiFactList = BiFactList
        self.FactFolder = FactFolder
        self.FactFolderLink = FactFolderLink

        Base.metadata.create_all(self.engine)
        self.session = sessionmaker(bind=self.engine)()
        self.commit_calls = 0
        self.rollback_calls = 0
        orig_commit = self.session.commit
        orig_rollback = self.session.rollback

        def _tracked_commit():
            self.commit_calls += 1
            return orig_commit()

        def _tracked_rollback():
            self.rollback_calls += 1
            return orig_rollback()

        self.session.commit = _tracked_commit
        self.session.rollback = _tracked_rollback

        self.user = SimpleNamespace(id=1, is_anonymous=False)
        self.raise_no_auth = False
        self.is_admin = True
        self.can_read = True
        self.order_ext_codes_by_order: dict[int, list[str]] = {}
        self.db_facts_calls: list[int] = []
        self.filter_calls: list[tuple[str, object]] = []
        self.allowed_dashboard_ids: set[int] | None = None
        self.favorite_dashboard_ids: set[int] = set()
        self.cache_store: dict[str, object] = {}
        self.cache_timeouts: list[int] = []
        self.cache_fail_read = False
        self.cache_fail_write = False

    def _record_sql(self, conn, cursor, statement, parameters, context, executemany):
        self.executed_sql.append(statement)

    def reset_tracking(self):
        self.executed_sql.clear()
        self.commit_calls = 0
        self.rollback_calls = 0
        self.db_facts_calls.clear()
        self.filter_calls.clear()

    @contextlib.contextmanager
    def api_client(self):
        harness = self

        class FakeNoAuthorizationError(Exception):
            pass

        class FakeG:
            @property
            def user(self):
                if harness.raise_no_auth:
                    raise FakeNoAuthorizationError("missing token")
                return harness.user

        fake_flask = types.ModuleType("flask")
        fake_flask.g = FakeG()
        fake_flask.Response = dict
        fake_flask.request = SimpleNamespace(get_json=lambda silent=True: None)

        def _noop_decorator(*_args, **_kwargs):
            return lambda fn: fn

        fake_fab = types.ModuleType("flask_appbuilder")
        fake_fab_api = types.ModuleType("flask_appbuilder.api")
        fake_fab_api.expose = _noop_decorator
        fake_fab_api.safe = lambda fn: fn
        fake_fab_api.rison = _noop_decorator
        fake_fab_sqla_iface = types.ModuleType(
            "flask_appbuilder.models.sqla.interface"
        )
        fake_fab_sqla_iface.SQLAInterface = lambda model, sess: (model, sess)

        fake_flask_login = types.ModuleType("flask_login")
        fake_flask_login.login_required = lambda fn: fn

        fake_jwt = types.ModuleType("flask_jwt_extended")
        fake_jwt_exc = types.ModuleType("flask_jwt_extended.exceptions")
        fake_jwt_exc.NoAuthorizationError = FakeNoAuthorizationError

        fake_ka = types.ModuleType("superset.korus_plugin.custom_models")
        fake_ka.Order = harness.Order
        fake_ka.ExtIntUser = harness.ExtIntUser
        fake_ka.BiFactList = harness.BiFactList
        fake_ka.FactFolder = harness.FactFolder
        fake_ka.FactFolderLink = harness.FactFolderLink
        fake_ka.assoc_user_company = harness.assoc_user_company
        fake_ka.assoc_dashboard_order = harness.assoc_dashboard_order
        fake_ka.assoc_chapter_order = harness.assoc_chapter_order
        fake_ka.lnk_chapter_dashboard = harness.lnk_chapter_dashboard
        fake_ka.assoc_role_chapter = harness.assoc_role_chapter
        fake_ka.assoc_role_company = harness.assoc_role_company

        class FakeBaseApi:
            def response(self, status_code: int, **kwargs):
                return {"status": status_code, **kwargs}

            def response_401(self):
                return {"status": 401}

            def response_500(self, message: str = ""):
                return {"status": 500, "message": message}

        class FakeAccessFilter:
            def __init__(self, col_name, datamodel):
                self.col_name = col_name

            def apply(self, query, value):
                harness.filter_calls.append(("DashboardAccessFilter", value))
                if harness.allowed_dashboard_ids is not None:
                    return query.filter(
                        harness.Dashboard.id.in_(harness.allowed_dashboard_ids)
                    )
                return query

        class FakeKorusFilter:
            def __init__(self, col_name, datamodel):
                self.col_name = col_name

            def apply(self, query, value):
                harness.filter_calls.append(("DashboardKorusAccessFilter", value))
                return query

        class FakeTitleFilter:
            def __init__(self, col_name, datamodel):
                self.col_name = col_name

            def apply(self, query, value):
                harness.filter_calls.append(("DashboardTitleOrSlugFilter", value))
                return query.filter(harness.Dashboard.dashboard_title.contains(value))

        class FakeFavoriteFilter:
            def __init__(self, col_name, datamodel):
                self.col_name = col_name

            def apply(self, query, value):
                harness.filter_calls.append(("DashboardFavoriteFilter", value))
                if value:
                    return query.filter(
                        harness.Dashboard.id.in_(harness.favorite_dashboard_ids)
                    )
                return query

        fake_superset = types.ModuleType("superset")
        fake_superset.__path__ = []
        fake_superset.appbuilder = SimpleNamespace(get_session=harness.session)
        fake_superset.db = SimpleNamespace(session=harness.session)
        fake_superset.security_manager = SimpleNamespace(
            is_admin=lambda: harness.is_admin,
            can_access=lambda perm, view: harness.can_read,
        )

        fake_korus_pkg = types.ModuleType("superset.korus_plugin")
        fake_korus_pkg.__path__ = []
        fake_korus_filters = types.ModuleType(
            "superset.korus_plugin.korus_custom_filters"
        )
        fake_korus_filters.DashboardKorusAccessFilter = FakeKorusFilter
        fake_korus_filters.test_lambda = lambda: "korus_marker"

        fake_bi_facts_exc = types.ModuleType("superset.bi_facts.exceptions")
        fake_bi_facts_exc.InvalidFilterValueError = ValueError

        fake_constants = types.ModuleType("superset.constants")
        fake_constants.FACT_TYPE_MAPPING = {
            "BASIC": "Базовый",
            "ADVANCED": "Производный",
        }
        for const_name in (
            "PRODUCT_SELECTOR_NAME",
            "TARGET_DATASOURCE_COLUMNS_ADV",
            "TARGET_DATASOURCE",
            "DATASOURCE_TYPE",
            "PERIOD_MAPPING_SELECTOR",
            "SELECTOR_DATASOURCES",
            "CUSTOM_PERIOD_SEPARATOR",
            "SOFT_CHARS_ORDER_TABLE",
        ):
            setattr(fake_constants, const_name, const_name)

        class FakeEndpointCache:
            def get(self, key: str):
                if harness.cache_fail_read:
                    raise RuntimeError("redis read down")
                return harness.cache_store.get(key)

            def set(self, key: str, value, timeout: int = 0):
                if harness.cache_fail_write:
                    raise RuntimeError("redis write down")
                harness.cache_timeouts.append(timeout)
                harness.cache_store[key] = value

        fake_extensions = types.ModuleType("superset.extensions")
        fake_extensions.db = SimpleNamespace(session=harness.session)
        fake_extensions.cache_manager = SimpleNamespace(cache=FakeEndpointCache())

        fake_dash_filters = types.ModuleType("superset.dashboards.filters")
        fake_dash_filters.DashboardAccessFilter = FakeAccessFilter
        fake_dash_filters.DashboardTitleOrSlugFilter = FakeTitleFilter
        fake_dash_filters.DashboardFavoriteFilter = FakeFavoriteFilter

        fake_models_dash = types.ModuleType("superset.models.dashboard")
        fake_models_dash.Dashboard = harness.Dashboard
        fake_models_slice = types.ModuleType("superset.models.slice")
        fake_models_slice.Slice = harness.Slice

        fake_views_base_api = types.ModuleType("superset.views.base_api")
        fake_views_base_api.BaseSupersetApi = FakeBaseApi
        fake_views_base = types.ModuleType("superset.views.base")
        fake_views_base.BaseSupersetView = object

        fake_audit = types.ModuleType("superset.utils.audit_logger")
        fake_audit.log_business_event = lambda *a, **k: None
        fake_utils_core = types.ModuleType("superset.utils.core")
        fake_utils_core.DatasourceType = object
        fake_user_sel = types.ModuleType("superset.user_selectors.services")
        fake_user_sel.ExtIntUserRepository = lambda sess: None
        fake_korus_utils = types.ModuleType("superset.korus_plugin.korus_utils")
        fake_korus_utils.KorusUtils = object
        fake_korus_no_joins = types.ModuleType(
            "superset.korus_plugin.korus_utils_no_joins"
        )
        fake_korus_no_joins.get_product_set_no_joins = lambda *a, **k: None
        fake_schemas = types.ModuleType("superset.korus_plugin.schemas")
        for s_name in (
            "UserCompaniesResponseSchema",
            "CompanyResponseSchema",
            "OrderResponseSchema",
            "OrdersByCompanyUserResponseSchema",
            "order_by_company_user_param_schema",
            "BooksTreeResponseSchema",
            "BookTreeSchema",
            "ChapterInTreeSchema",
            "DashboardInTreeSchema",
        ):
            setattr(fake_schemas, s_name, object)
        fake_daos_ds = types.ModuleType("superset.daos.datasource")
        fake_daos_ds.Datasource = object
        fake_daos_ds.DatasourceDAO = object
        fake_daos_exc = types.ModuleType("superset.daos.exceptions")
        fake_daos_exc.DatasourceTypeNotSupportedError = Exception
        fake_daos_exc.DatasourceNotFound = Exception
        fake_exc = types.ModuleType("superset.exceptions")
        fake_exc.SupersetSecurityException = Exception
        fake_exc.SupersetException = Exception
        fake_typing = types.ModuleType("superset.superset_typing")
        fake_typing.FlaskResponse = dict
        fake_simplejson = types.ModuleType("simplejson")
        fake_simplejson.dumps = json.dumps
        fake_simplejson.loads = json.loads

        overrides = {
            "flask": fake_flask,
            "flask_appbuilder": fake_fab,
            "flask_appbuilder.api": fake_fab_api,
            "flask_appbuilder.models": types.ModuleType("flask_appbuilder.models"),
            "flask_appbuilder.models.sqla": types.ModuleType(
                "flask_appbuilder.models.sqla"
            ),
            "flask_appbuilder.models.sqla.interface": fake_fab_sqla_iface,
            "flask_login": fake_flask_login,
            "flask_jwt_extended": fake_jwt,
            "flask_jwt_extended.exceptions": fake_jwt_exc,
            "simplejson": fake_simplejson,
            "superset": fake_superset,
            "superset.constants": fake_constants,
            "superset.extensions": fake_extensions,
            "superset.dashboards": types.ModuleType("superset.dashboards"),
            "superset.dashboards.filters": fake_dash_filters,
            "superset.models": types.ModuleType("superset.models"),
            "superset.models.dashboard": fake_models_dash,
            "superset.models.slice": fake_models_slice,
            "superset.views": types.ModuleType("superset.views"),
            "superset.views.base_api": fake_views_base_api,
            "superset.views.base": fake_views_base,
            "superset.utils": types.ModuleType("superset.utils"),
            "superset.utils.audit_logger": fake_audit,
            "superset.utils.core": fake_utils_core,
            "superset.user_selectors": types.ModuleType("superset.user_selectors"),
            "superset.user_selectors.services": fake_user_sel,
            "superset.daos": types.ModuleType("superset.daos"),
            "superset.daos.datasource": fake_daos_ds,
            "superset.daos.exceptions": fake_daos_exc,
            "superset.exceptions": fake_exc,
            "superset.superset_typing": fake_typing,
            "superset.korus_plugin": fake_korus_pkg,
            "superset.korus_plugin.custom_models": fake_ka,
            "superset.korus_plugin.korus_custom_filters": fake_korus_filters,
            "superset.korus_plugin.korus_utils": fake_korus_utils,
            "superset.korus_plugin.korus_utils_no_joins": fake_korus_no_joins,
            "superset.korus_plugin.schemas": fake_schemas,
            "superset.korus_plugin.dashboard_facts": dashboard_facts,
            "superset.bi_facts": types.ModuleType("superset.bi_facts"),
            "superset.bi_facts.exceptions": fake_bi_facts_exc,
        }

        with _patched_sys_modules(overrides):
            bi_fact_repo_mod = _load_module_from_path(
                "superset_bi_fact_repo_endpoint_test",
                "superset/bi_facts/services/bi_fact_repository.py",
            )
            real_bi_fact_repo = bi_fact_repo_mod.BiFactRepository(
                session=harness.session
            )

            class FakeDbFactsRepo:
                def get_ext_codes_by_order_id(self, order_id: int) -> list[str]:
                    harness.db_facts_calls.append(order_id)
                    return list(harness.order_ext_codes_by_order.get(order_id, []))

            class FakeBiFactHelpers:
                def __init__(self):
                    self.db_facts_repository = FakeDbFactsRepo()
                    self.bi_fact_repository = real_bi_fact_repo

            fake_bi_helpers = types.ModuleType("superset.bi_facts.helpers")
            fake_bi_helpers.BiFactHelpers = FakeBiFactHelpers
            sys.modules["superset.bi_facts.helpers"] = fake_bi_helpers

            try:
                api_mod = _load_module_from_path(
                    "superset.korus_plugin.api",
                    "superset/korus_plugin/api.py",
                )
                yield api_mod.BooksRestApi()
            finally:
                sys.modules.pop("superset.bi_facts.helpers", None)
                sys.modules.pop("superset.korus_plugin.api", None)


def _seed_standard_data(h: _EndpointHarness):
    s = h.session
    s.add_all(
        [
            h.Order(id=100, name="Basic Active", is_actual=True, id_company=10),
            h.Order(id=101, name="On Hold Order", is_actual=False, id_company=10),
            h.Order(id=102, name="Foreign Order", is_actual=True, id_company=20),
            h.Order(id=200, name="Special Order", is_actual=True, id_company=10),
            h.Order(id=300, name="Empty Order", is_actual=True, id_company=10),
            h.ExtIntUser(id=1, is_external=True),
            h.ExtIntUser(id=2, is_external=False),
            h.BiFactList(
                ext_code="V_CUR",
                sdesc_ru="Объём продаж",
                calc_rule_ecode="",
                calc_rule_sql="V",
                calc_rule_sql_parsed="SUM(V)",
                fact_type="Базовый",
                source_data_column="V",
            ),
            h.BiFactList(
                ext_code="U_CUR",
                sdesc_ru="Упаковки",
                calc_rule_ecode="",
                calc_rule_sql="U",
                calc_rule_sql_parsed="SUM(U)",
                fact_type="Базовый",
                source_data_column="U",
            ),
            h.FactFolder(id=1, parent_id=None, name="Продажи", display_order=1),
            h.FactFolderLink(ext_code="V_CUR", id_folder=1, display_order=1),
            h.FactFolderLink(ext_code="U_CUR", id_folder=1, display_order=2),
        ]
    )

    slc1 = h.Slice(id=11, uuid="uuid-11", params=json.dumps({"metrics": ["V_CUR"]}))
    slc2 = h.Slice(id=12, uuid="uuid-12", params=json.dumps({"metrics": ["U_CUR"]}))
    slc_bad = h.Slice(id=13, uuid="uuid-13", params="{not valid json")
    d1 = h.Dashboard(
        id=1, dashboard_title="Sales Overview", slug="sales", slices=[slc1, slc_bad]
    )
    d2 = h.Dashboard(
        id=2, dashboard_title="Units Report", slug="units", slices=[slc2]
    )
    d3 = h.Dashboard(
        id=3, dashboard_title="Other Order Dash", slug="other", slices=[slc2]
    )
    s.add_all([slc1, slc2, slc_bad, d1, d2, d3])
    s.flush()

    s.execute(
        h.assoc_user_company.insert(),
        [{"id_user": 1, "id_company": 10}, {"id_user": 2, "id_company": 10}],
    )
    s.execute(
        h.assoc_dashboard_order.insert(),
        [
            {"id_dashboard": 1, "id_order": 100},
            {"id_dashboard": 1, "id_order": 101},
            {"id_dashboard": 1, "id_order": 102},
            {"id_dashboard": 3, "id_order": 999},
            # Also link d1 to special order 200 in basic table to verify special branch ignores it
            {"id_dashboard": 1, "id_order": 200},
        ],
    )
    s.execute(
        h.assoc_chapter_order.insert(),
        [{"id_chapter": 50, "id_order": 200, "enabled": True}],
    )
    s.execute(
        h.lnk_chapter_dashboard.insert(),
        [{"id_chapter": 50, "id_dashboard": 2}],
    )
    s.commit()
    h.order_ext_codes_by_order = {
        100: ["V"],
        101: ["V"],
        102: ["V"],
        200: ["U"],
        300: ["V"],
    }
    h.reset_tracking()


def test_get_dashboard_facts_auth_and_early_cutoffs():
    h = _EndpointHarness()
    _seed_standard_data(h)

    with h.api_client() as api:
        # Anonymous / missing auth -> 401 with 0 SQL
        h.user = None
        assert api.get_dashboard_facts(rison={"order_id": 100}) == {"status": 401}
        assert h.executed_sql == []

        h.user = SimpleNamespace(id=1, is_anonymous=True)
        assert api.get_dashboard_facts(rison={"order_id": 100}) == {"status": 401}
        assert h.executed_sql == []

        h.raise_no_auth = True
        assert api.get_dashboard_facts(rison={"order_id": 100}) == {"status": 401}
        h.raise_no_auth = False

        # Missing / invalid / boolean / overflow / None rison -> 200 empty with 0 SQL
        h.user = SimpleNamespace(id=1, is_anonymous=False, roles=[SimpleNamespace(id=1)])
        for bad_rison in (
            None,
            {},
            {"order_id": 0},
            {"order_id": -3},
            {"order_id": True},
            {"order_id": 10**20},
        ):
            res = api.get_dashboard_facts(rison=bad_rison)
            assert res == {"status": 200, "result": {"facts": [], "dashboards": []}}
        assert h.executed_sql == []
        assert h.commit_calls == 0

        # Non-admin without can_read -> 200 empty with 0 SQL
        h.is_admin = False
        h.can_read = False
        res = api.get_dashboard_facts(rison={"order_id": 100})
        assert res == {"status": 200, "result": {"facts": [], "dashboards": []}}
        assert h.executed_sql == []
        assert h.commit_calls == 0


def test_get_dashboard_facts_order_access_guard_blocks_on_hold_and_foreign_orders():
    h = _EndpointHarness()
    _seed_standard_data(h)

    with h.api_client() as api:
        h.is_admin = False
        h.can_read = True

        # External user on on_hold order (id=101) -> denied before touching dashboards/BiFactList
        h.user = SimpleNamespace(id=1, is_anonymous=False)
        res = api.get_dashboard_facts(rison={"order_id": 101})
        assert res == {"status": 200, "result": {"facts": [], "dashboards": []}}
        assert not any("bi_fact_list" in q for q in h.executed_sql)
        assert not any("dashboards" in q for q in h.executed_sql)
        assert h.db_facts_calls == []
        assert h.commit_calls == 0

        # External user on foreign-company order (id=102) -> denied
        h.reset_tracking()
        res = api.get_dashboard_facts(rison={"order_id": 102})
        assert res == {"status": 200, "result": {"facts": [], "dashboards": []}}
        assert not any("dashboards" in q for q in h.executed_sql)
        assert h.db_facts_calls == []

        # Internal user (id=2, is_external=False) on on_hold order (id=101) -> allowed
        h.reset_tracking()
        h.user = SimpleNamespace(id=2, is_anonymous=False)
        res = api.get_dashboard_facts(rison={"order_id": 101})
        assert res["status"] == 200
        assert res["result"]["dashboards"] == [{"id": 1, "facts": ["V_CUR"]}]
        assert [name for name, _ in h.filter_calls] == [
            "DashboardAccessFilter",
            "DashboardKorusAccessFilter",
        ]
        assert h.commit_calls == 0


def test_get_dashboard_facts_admin_selectivity_special_order_and_single_bifact_scan():
    h = _EndpointHarness()
    _seed_standard_data(h)

    with h.api_client() as api:
        h.is_admin = True
        h.user = SimpleNamespace(id=1, is_anonymous=False)

        # Basic order 100 -> only dashboard 1 (ignores dashboard 3 from order 999)
        res = api.get_dashboard_facts(rison={"order_id": 100})
        assert res == {
            "status": 200,
            "result": {
                "facts": [{"ext_code": "V_CUR", "sdesc_ru": "Объём продаж"}],
                "dashboards": [{"id": 1, "facts": ["V_CUR"]}],
            },
        }
        assert sum(1 for q in h.executed_sql if "bi_fact_list" in q) == 1
        assert any("lnk_dashboard_orders" in q for q in h.executed_sql)
        assert h.commit_calls == 0

        # Special order 200 -> uses lnk_chapter_dashboard/lnk_chapter_order -> dashboard 2 only
        h.reset_tracking()
        res = api.get_dashboard_facts(rison={"order_id": 200})
        assert res == {
            "status": 200,
            "result": {
                "facts": [{"ext_code": "U_CUR", "sdesc_ru": "Упаковки"}],
                "dashboards": [{"id": 2, "facts": ["U_CUR"]}],
            },
        }
        assert any("lnk_chapter_dashboard" in q for q in h.executed_sql)
        assert not any("lnk_dashboard_orders" in q for q in h.executed_sql)
        # Second request reuses Redis-cached BiFactList (0 extra SQL scans)
        assert sum(1 for q in h.executed_sql if "bi_fact_list" in q) == 0
        assert h.commit_calls == 0


def test_get_dashboard_facts_empty_dashboards_empty_ext_codes_filters_and_rollback():
    h = _EndpointHarness()
    _seed_standard_data(h)

    with h.api_client() as api:
        h.is_admin = True

        # Empty dashboards for order 300 -> 0 ClickHouse and 0 BiFactList queries
        res = api.get_dashboard_facts(rison={"order_id": 300})
        assert res == {"status": 200, "result": {"facts": [], "dashboards": []}}
        assert h.db_facts_calls == []
        assert not any("bi_fact_list" in q for q in h.executed_sql)

        # Empty order_ext_codes -> short-circuits BEFORE querying BiFactList
        h.reset_tracking()
        h.order_ext_codes_by_order[100] = []
        res = api.get_dashboard_facts(rison={"order_id": 100})
        assert res == {"status": 200, "result": {"facts": [], "dashboards": []}}
        assert h.db_facts_calls == [100]
        assert not any("bi_fact_list" in q for q in h.executed_sql)

        # Non-matching ext_codes -> order_facts_raw == [] short-circuits before Dashboard load
        h.reset_tracking()
        h.order_ext_codes_by_order[100] = ["UNKNOWN_FACT_XYZ"]
        res = api.get_dashboard_facts(rison={"order_id": 100})
        assert res == {"status": 200, "result": {"facts": [], "dashboards": []}}
        assert not any("FROM slices" in q for q in h.executed_sql)

        # Title and favorite filters narrow dashboards
        h.reset_tracking()
        h.order_ext_codes_by_order[100] = ["V"]
        h.favorite_dashboard_ids = {1}
        res = api.get_dashboard_facts(
            rison={
                "order_id": 100,
                "title_or_slug": "Sales",
                "dashboard_is_favorite": True,
            }
        )
        assert res["status"] == 200
        assert res["result"]["dashboards"] == [{"id": 1, "facts": ["V_CUR"]}]
        assert ("DashboardTitleOrSlugFilter", "Sales") in h.filter_calls
        assert ("DashboardFavoriteFilter", True) in h.filter_calls

        # Exception path -> rolls back session and returns 500
        h.reset_tracking()
        orig_query = h.session.query
        h.session.query = MagicMock(side_effect=RuntimeError("db failure"))
        try:
            res = api.get_dashboard_facts(rison={"order_id": 100})
        finally:
            h.session.query = orig_query
        assert res == {"status": 500, "message": "Error getting dashboard facts"}
        assert h.rollback_calls == 1
        assert h.commit_calls == 0


def test_get_dashboard_facts_caches_bi_fact_list_as_plain_dicts_and_handles_redis_errors():
    h = _EndpointHarness()
    _seed_standard_data(h)
    h.order_ext_codes_by_order[100] = ["V"]
    h.reset_tracking()

    with h.api_client() as api:
        h.is_admin = True

        # Cold call queries bi_fact_list once and stores plain dicts with TTL 300s
        res1 = api.get_dashboard_facts(rison={"order_id": 100})
        assert res1["status"] == 200
        assert res1["result"]["dashboards"] == [{"id": 1, "facts": ["V_CUR"]}]
        assert sum(1 for q in h.executed_sql if "bi_fact_list" in q) == 1
        assert h.cache_timeouts == [300]
        cached_val = h.cache_store["bi_facts:all_bi_facts_projection"]
        assert isinstance(cached_val, list) and all(isinstance(r, dict) for r in cached_val)

        # Warm call hits Redis and runs 0 bi_fact_list SQL queries
        h.reset_tracking()
        res2 = api.get_dashboard_facts(rison={"order_id": 100})
        assert res2 == res1
        assert sum(1 for q in h.executed_sql if "bi_fact_list" in q) == 0

        # Redis read/write failure falls back cleanly to DB without 500
        h.reset_tracking()
        h.cache_fail_read = True
        h.cache_fail_write = True
        res3 = api.get_dashboard_facts(rison={"order_id": 100})
        assert res3 == res1
        assert sum(1 for q in h.executed_sql if "bi_fact_list" in q) == 1


def test_get_dashboard_facts_basic_order_respects_role_company_chapters_and_outside_dashboards():
    h = _EndpointHarness()
    _seed_standard_data(h)

    # Place d2 in chapter 50 (linked to role 9 in company 10 AND role 77 in foreign company 20)
    # and link to basic order 100 (company 10).
    # d1 is NOT in any chapter (outside books) and stays visible to non-admin on basic order 100.
    h.session.execute(
        h.assoc_dashboard_order.insert(),
        [{"id_dashboard": 2, "id_order": 100}],
    )
    h.session.execute(
        h.assoc_role_chapter.insert(),
        [
            {"id_role": 9, "id_chapter": 50},
            {"id_role": 77, "id_chapter": 50},
        ],
    )
    h.session.execute(
        h.assoc_role_company.insert(),
        [
            {"id_role": 1, "id_company": 10},
            {"id_role": 9, "id_company": 10},
            {"id_role": 77, "id_company": 20},
        ],
    )
    h.session.commit()
    h.order_ext_codes_by_order[100] = ["V", "U"]
    h.reset_tracking()

    with h.api_client() as api:
        h.is_admin = False
        h.can_read = True

        # User with no roles sees only outside-book dashboard d1
        h.user = SimpleNamespace(id=1, is_anonymous=False, roles=[])
        res0 = api.get_dashboard_facts(rison={"order_id": 100})
        assert res0["status"] == 200
        assert res0["result"]["dashboards"] == [{"id": 1, "facts": ["V_CUR"]}]

        # Multi-company user with role 1 (company 10) + role 77 (company 20, owns ch 50)
        # must NOT see d2 on company 10's order 100 because role 77 belongs to company 20
        h.reset_tracking()
        h.user = SimpleNamespace(
            id=1,
            is_anonymous=False,
            roles=[SimpleNamespace(id=1), SimpleNamespace(id=77)],
        )
        res = api.get_dashboard_facts(rison={"order_id": 100})
        assert res["status"] == 200
        assert res["result"]["dashboards"] == [{"id": 1, "facts": ["V_CUR"]}]

        # User with role 9 (company 10, owns ch 50) sees BOTH d1 (outside books) and d2
        h.reset_tracking()
        h.user = SimpleNamespace(
            id=1, is_anonymous=False, roles=[SimpleNamespace(id=9)]
        )
        res = api.get_dashboard_facts(rison={"order_id": 100})
        assert res["status"] == 200
        assert [d["id"] for d in res["result"]["dashboards"]] == [1, 2]
