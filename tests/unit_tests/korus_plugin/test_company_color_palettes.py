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

import ast
import contextlib
import enum
import importlib.util
import json
import sys
import types
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

from sqlalchemy import Column, Integer, String, create_engine, event
from sqlalchemy.dialects import postgresql
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import declarative_base, sessionmaker

REPO_ROOT = Path(__file__).resolve().parents[3]


def _load_module_from_path(name: str, rel_path: str):
    spec = importlib.util.spec_from_file_location(name, REPO_ROOT / rel_path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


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


class _PaletteEndpointHarness:
    """Loads real schemas, custom_models, and KorusCurrentUserRestApi against SQLite."""

    def __init__(self):
        self.Base = declarative_base()
        Base = self.Base

        class User(Base):
            __tablename__ = "ab_user"
            id = Column(Integer, primary_key=True)
            first_name = Column(String(64))
            last_name = Column(String(64))
            username = Column(String(64), nullable=False)
            email = Column(String(120))

        class Role(Base):
            __tablename__ = "ab_role"
            id = Column(Integer, primary_key=True)
            name = Column(String(64), nullable=False)

        class Dashboard(Base):
            __tablename__ = "dashboards"
            id = Column(Integer, primary_key=True)

        self.User = User
        self.Role = Role
        self.Dashboard = Dashboard

        class FakeNoAuthorizationError(Exception):
            pass

        self.FakeNoAuthorizationError = FakeNoAuthorizationError

        fake_fab = types.ModuleType("flask_appbuilder")
        fake_fab.Model = Base
        fake_fab_sec = types.ModuleType("flask_appbuilder.security")
        fake_fab_sec_sqla = types.ModuleType("flask_appbuilder.security.sqla")
        fake_fab_sec_models = types.ModuleType(
            "flask_appbuilder.security.sqla.models"
        )
        fake_fab_sec_models.User = User
        fake_fab_sec_models.Role = Role

        class _UserCustomSelectorsValueType(enum.Enum):
            VALUE = "value"

        class _CustomProductsValueType(enum.Enum):
            BASIC = "basic"

        fake_ucs = types.ModuleType("superset.user_custom_selectors")
        fake_ucs_const = types.ModuleType("superset.user_custom_selectors.constants")
        fake_ucs_const.UserCustomSelectorsValueType = _UserCustomSelectorsValueType
        fake_cp = types.ModuleType("superset.custom_products")
        fake_cp_const = types.ModuleType("superset.custom_products.constants")
        fake_cp_const.CustomProductsValueType = _CustomProductsValueType

        fake_superset = types.ModuleType("superset")
        fake_superset.__path__ = []
        fake_korus_pkg = types.ModuleType("superset.korus_plugin")
        fake_korus_pkg.__path__ = []
        fake_sqlglot = types.ModuleType("sqlglot")
        fake_sqlglot_expr = types.ModuleType("sqlglot.expressions")
        fake_sqlglot_expr.false = None

        model_overrides = {
            "flask_appbuilder": fake_fab,
            "flask_appbuilder.security": fake_fab_sec,
            "flask_appbuilder.security.sqla": fake_fab_sec_sqla,
            "flask_appbuilder.security.sqla.models": fake_fab_sec_models,
            "sqlglot": fake_sqlglot,
            "sqlglot.expressions": fake_sqlglot_expr,
            "superset": fake_superset,
            "superset.korus_plugin": fake_korus_pkg,
            "superset.user_custom_selectors": fake_ucs,
            "superset.user_custom_selectors.constants": fake_ucs_const,
            "superset.custom_products": fake_cp,
            "superset.custom_products.constants": fake_cp_const,
        }

        with _patched_sys_modules(model_overrides):
            saved_korus_mods = {
                k: sys.modules.get(k)
                for k in (
                    "superset.korus_plugin.custom_models",
                    "superset.korus_plugin.schemas",
                )
            }
            try:
                self.ka = _load_module_from_path(
                    "superset.korus_plugin.custom_models",
                    "superset/korus_plugin/custom_models.py",
                )
                self.schemas = _load_module_from_path(
                    "superset.korus_plugin.schemas",
                    "superset/korus_plugin/schemas.py",
                )
            finally:
                for k, prev in saved_korus_mods.items():
                    if prev is None:
                        sys.modules.pop(k, None)
                    else:
                        sys.modules[k] = prev

        self.engine = create_engine(
            "sqlite:///:memory:",
            execution_options={"schema_translate_map": {"extra_meta": None}},
        )

        @event.listens_for(self.engine, "connect")
        def _enable_sqlite_fks(dbapi_conn, _conn_record):
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        Base.metadata.create_all(
            self.engine,
            tables=[
                self.User.__table__,
                self.ka.Company.__table__,
                self.ka.assoc_user_company,
                self.ka.CompanyColorPalette.__table__,
                self.ka.UserCompanyActivePalette.__table__,
            ],
        )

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

        self.user = None
        self.roles: list[str] = ["Gamma"]
        self.raise_no_auth = False
        self.request_payload = None

    def reset_tracking(self):
        self.commit_calls = 0
        self.rollback_calls = 0

    def as_user(self, user_row, roles: list[str] | None = None):
        self.user = SimpleNamespace(
            id=user_row.id,
            first_name=user_row.first_name,
            last_name=user_row.last_name,
            username=user_row.username,
            email=user_row.email,
            is_anonymous=False,
        )
        self.roles = roles if roles is not None else ["Gamma"]

    @contextlib.contextmanager
    def api_client(self):
        harness = self

        class FakeG:
            @property
            def user(self):
                if harness.raise_no_auth:
                    raise harness.FakeNoAuthorizationError("missing token")
                return harness.user

        fake_flask = types.ModuleType("flask")
        fake_flask.g = FakeG()
        fake_flask.Response = dict
        fake_flask.request = SimpleNamespace(
            get_json=lambda silent=True: harness.request_payload
        )

        def _noop_decorator(*_args, **_kwargs):
            return lambda fn: fn

        fake_fab = types.ModuleType("flask_appbuilder")
        fake_fab.Model = harness.Base
        fake_fab_api = types.ModuleType("flask_appbuilder.api")
        fake_fab_api.expose = _noop_decorator
        fake_fab_api.safe = lambda fn: fn
        fake_fab_api.rison = _noop_decorator

        fake_flask_login = types.ModuleType("flask_login")
        fake_flask_login.login_required = lambda fn: fn

        fake_jwt_exc = types.ModuleType("flask_jwt_extended.exceptions")
        fake_jwt_exc.NoAuthorizationError = harness.FakeNoAuthorizationError

        class FakeBaseApi:
            def response(self, status_code: int, **kwargs):
                return {"status": status_code, **kwargs}

            def response_400(self, message: object = "Bad request"):
                return {"status": 400, "message": message}

            def response_401(self):
                return {"status": 401}

            def response_404(self):
                return {"status": 404}

            def response_500(self, message: str = ""):
                return {"status": 500, "message": message}

        fake_superset = types.ModuleType("superset")
        fake_superset.__path__ = []
        fake_superset.appbuilder = SimpleNamespace(get_session=harness.session)
        fake_superset.db = SimpleNamespace(session=harness.session)
        fake_superset.security_manager = SimpleNamespace(
            get_user_roles=lambda: [SimpleNamespace(name=r) for r in harness.roles],
            is_admin=lambda: "Admin" in harness.roles,
        )

        fake_korus_pkg = types.ModuleType("superset.korus_plugin")
        fake_korus_pkg.__path__ = []

        fake_constants = types.ModuleType("superset.constants")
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

        fake_dash_filters = types.ModuleType("superset.dashboards.filters")
        fake_dash_filters.DashboardTitleOrSlugFilter = object
        fake_dash_filters.DashboardFavoriteFilter = object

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
            "flask_login": fake_flask_login,
            "flask_jwt_extended": types.ModuleType("flask_jwt_extended"),
            "flask_jwt_extended.exceptions": fake_jwt_exc,
            "simplejson": fake_simplejson,
            "superset": fake_superset,
            "superset.constants": fake_constants,
            "superset.dashboards": types.ModuleType("superset.dashboards"),
            "superset.dashboards.filters": fake_dash_filters,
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
            "superset.korus_plugin.custom_models": harness.ka,
            "superset.korus_plugin.schemas": harness.schemas,
            "superset.korus_plugin.korus_utils": fake_korus_utils,
            "superset.korus_plugin.korus_utils_no_joins": fake_korus_no_joins,
        }

        with _patched_sys_modules(overrides):
            try:
                api_mod = _load_module_from_path(
                    "superset.korus_plugin.api",
                    "superset/korus_plugin/api.py",
                )
                yield api_mod.KorusCurrentUserRestApi(), api_mod
            finally:
                sys.modules.pop("superset.korus_plugin.api", None)


def _seed_users_and_companies(h: _PaletteEndpointHarness):
    s = h.session
    user_a = h.User(
        id=1,
        first_name="Alice",
        last_name="Smith",
        username="asmith",
        email="alice@secret.test",
    )
    user_b = h.User(
        id=2,
        first_name="Bob",
        last_name="",
        username="bsmith",
        email="bob@secret.test",
    )
    user_c = h.User(
        id=3,
        first_name="",
        last_name="",
        username="charlie_u",
        email="charlie@secret.test",
    )
    admin_u = h.User(
        id=99,
        first_name="Super",
        last_name="Admin",
        username="admin",
        email="admin@secret.test",
    )
    comp_10 = h.ka.Company(id=10, name="Company Ten")
    comp_20 = h.ka.Company(id=20, name="Company Twenty")
    s.add_all([user_a, user_b, user_c, admin_u, comp_10, comp_20])
    s.flush()
    s.execute(
        h.ka.assoc_user_company.insert(),
        [
            {"id_user": 1, "id_company": 10},
            {"id_user": 2, "id_company": 10},
            {"id_user": 2, "id_company": 20},
            {"id_user": 3, "id_company": 10},
        ],
    )
    s.commit()
    h.reset_tracking()
    return SimpleNamespace(a=user_a, b=user_b, c=user_c, admin=admin_u)


def test_auth_and_company_access_guards():
    h = _PaletteEndpointHarness()
    users = _seed_users_and_companies(h)

    with h.api_client() as (api, _api_mod):
        # 1) Unauthenticated (None, anonymous, NoAuthorizationError) -> 401
        for call in (
            lambda: api.get_company_palettes(10),
            lambda: api.upsert_my_company_palette(10),
            lambda: api.delete_my_company_palette(10),
            lambda: api.set_active_company_palette(10),
        ):
            h.user = None
            h.raise_no_auth = False
            assert call() == {"status": 401}

            h.user = SimpleNamespace(id=1, is_anonymous=True)
            assert call() == {"status": 401}

            h.raise_no_auth = True
            assert call() == {"status": 401}
            h.raise_no_auth = False

        # 2) Invalid or overflowing company_id -> 400
        h.as_user(users.a)
        h.request_payload = {"colors": ["#112233"]}
        for bad_cid in (0, -1, True, False, 9_223_372_036_854_775_808):
            assert api.get_company_palettes(bad_cid)["status"] == 400
            assert api.upsert_my_company_palette(bad_cid)["status"] == 400
            assert api.delete_my_company_palette(bad_cid)["status"] == 400
            assert api.set_active_company_palette(bad_cid)["status"] == 400

        # 3) Foreign or missing company -> 404 for non-admin
        h.as_user(users.a)  # only in company 10, not 20
        assert api.get_company_palettes(20) == {"status": 404}
        assert api.upsert_my_company_palette(20) == {"status": 404}
        assert api.delete_my_company_palette(20) == {"status": 404}
        assert api.set_active_company_palette(20) == {"status": 404}
        assert api.get_company_palettes(999) == {"status": 404}

        # 4) Admin can access/create/share in any existing company, still 404 on non-existent
        h.as_user(users.admin, roles=["Admin"])
        assert api.get_company_palettes(999) == {"status": 404}
        h.request_payload = {"colors": ["#123456"], "is_shared": True, "name": "Admin Brand"}
        res = api.upsert_my_company_palette(20)
        assert res["status"] == 200
        assert res["result"]["my_palette"]["company_id"] == 20
        assert res["result"]["my_palette"]["is_shared"] is True
        assert api.get_company_palettes(20)["status"] == 200
        assert api.delete_my_company_palette(20)["result"]["deleted"] is True


def test_payload_validation_and_normalization():
    h = _PaletteEndpointHarness()
    users = _seed_users_and_companies(h)

    with h.api_client() as (api, _api_mod):
        h.as_user(users.a)

        # Invalid payloads for PUT /mine/
        bad_upsert_payloads = [
            None,
            [],
            "not-json",
            {},
            {"colors": None},
            {"colors": "#112233"},
            {"colors": []},
            {"colors": ["#112233"] * 21},
            {"colors": ["red"]},
            {"colors": ["#FFF"]},
            {"colors": ["#GGGGGG"]},
            {"colors": [123]},
            {"colors": ["#112233"], "name": "x" * 121},
            {"colors": ["#112233"], "unknown_key": 1},
        ]
        for payload in bad_upsert_payloads:
            h.request_payload = payload
            res = api.upsert_my_company_palette(10)
            assert res["status"] == 400, f"Expected 400 for {payload!r}, got {res!r}"

        # Invalid payloads for PUT /active/
        bad_active_payloads = [
            None,
            [],
            {},
            {"palette_id": True},
            {"palette_id": False},
            {"palette_id": 0},
            {"palette_id": -1},
            {"palette_id": 9_223_372_036_854_775_808},
            {"palette_id": "abc"},
        ]
        for payload in bad_active_payloads:
            h.request_payload = payload
            res = api.set_active_company_palette(10)
            assert res["status"] == 400, f"Expected 400 for {payload!r}, got {res!r}"

        # Valid normalization: whitespace stripped, hex uppercased, blank name -> None, 120 chars allowed
        h.request_payload = {
            "colors": ["  #a1b2c3 ", "#00ff00"],
            "name": "   ",
            "is_shared": False,
        }
        res = api.upsert_my_company_palette(10)
        assert res["status"] == 200
        assert res["result"]["my_palette"]["colors"] == ["#A1B2C3", "#00FF00"]
        assert res["result"]["my_palette"]["name"] is None
        assert res["result"]["active_palette_id"] == res["result"]["my_palette"]["id"]

        h.request_payload = {
            "colors": ["#abcdef"],
            "name": "  " + ("Z" * 120) + "  ",
        }
        res2 = api.upsert_my_company_palette(10)
        assert res2["status"] == 200
        assert res2["result"]["my_palette"]["colors"] == ["#ABCDEF"]
        assert res2["result"]["my_palette"]["name"] == "Z" * 120


def test_shared_palettes_flow_and_idor():
    h = _PaletteEndpointHarness()
    users = _seed_users_and_companies(h)

    with h.api_client() as (api, _api_mod):
        # 1) User A saves personal palette (is_shared=False)
        h.as_user(users.a)
        h.request_payload = {
            "colors": ["#112233", "#445566"],
            "name": "Alice Private",
            "is_shared": False,
        }
        res_a = api.upsert_my_company_palette(10)
        assert res_a["status"] == 200
        palette_a_id = res_a["result"]["my_palette"]["id"]
        assert res_a["result"]["active_palette_id"] == palette_a_id

        # 2) User B in same company sees empty shared_palettes and gets 404 activating A's private palette
        h.as_user(users.b)
        h.reset_tracking()
        res_b_get = api.get_company_palettes(10)
        assert res_b_get == {
            "status": 200,
            "result": {
                "my_palette": None,
                "shared_palettes": [],
                "active_palette_id": None,
            },
        }
        assert h.commit_calls == 0

        h.request_payload = {"palette_id": palette_a_id}
        assert api.set_active_company_palette(10) == {"status": 404}

        # 3) User A enables is_shared=True
        h.as_user(users.a)
        h.request_payload = {
            "colors": ["#112233", "#445566"],
            "name": "Alice Shared",
            "is_shared": True,
        }
        res_a2 = api.upsert_my_company_palette(10)
        assert res_a2["status"] == 200
        assert res_a2["result"]["my_palette"]["id"] == palette_a_id
        assert res_a2["result"]["my_palette"]["is_shared"] is True

        # User A does NOT see own palette duplicated in shared_palettes
        h.reset_tracking()
        res_a_get = api.get_company_palettes(10)
        assert h.commit_calls == 0
        assert res_a_get["result"]["my_palette"]["id"] == palette_a_id
        assert res_a_get["result"]["shared_palettes"] == []
        assert res_a_get["result"]["active_palette_id"] == palette_a_id

        # 4) User B sees User A's palette with safe owner_name and NO email, and activates it
        h.as_user(users.b)
        res_b_get2 = api.get_company_palettes(10)
        shared = res_b_get2["result"]["shared_palettes"]
        assert len(shared) == 1
        assert shared[0]["id"] == palette_a_id
        assert shared[0]["owner_name"] == "Alice Smith"
        assert "email" not in shared[0]
        assert "alice@secret.test" not in json.dumps(res_b_get2)

        h.request_payload = {"palette_id": palette_a_id}
        assert api.set_active_company_palette(10) == {
            "status": 200,
            "result": {"active_palette_id": palette_a_id},
        }
        assert api.get_company_palettes(10)["result"]["active_palette_id"] == palette_a_id

        # Cross-company IDOR: User B in company 20 cannot select A's shared palette from company 10
        h.request_payload = {"palette_id": palette_a_id}
        assert api.set_active_company_palette(20) == {"status": 404}

        # User A's active palette is untouched
        h.as_user(users.a)
        assert api.get_company_palettes(10)["result"]["active_palette_id"] == palette_a_id

        # 5) User A unshares (is_shared=False, activate=False) -> User B's active choice resets to None
        h.request_payload = {
            "colors": ["#112233", "#445566"],
            "name": "Alice Unshared",
            "is_shared": False,
            "activate": False,
        }
        res_a3 = api.upsert_my_company_palette(10)
        assert res_a3["status"] == 200
        assert res_a3["result"]["active_palette_id"] == palette_a_id

        h.as_user(users.b)
        h.reset_tracking()
        res_b_after_unshare = api.get_company_palettes(10)
        assert h.commit_calls == 0
        assert res_b_after_unshare["result"]["shared_palettes"] == []
        assert res_b_after_unshare["result"]["active_palette_id"] is None

        # Also test clearing active palette explicitly with palette_id=None
        h.as_user(users.a)
        h.request_payload = {"palette_id": None}
        assert api.set_active_company_palette(10) == {
            "status": 200,
            "result": {"active_palette_id": None},
        }
        assert api.get_company_palettes(10)["result"]["active_palette_id"] is None


def test_shared_ordering_owner_names_activate_false_and_delete():
    h = _PaletteEndpointHarness()
    users = _seed_users_and_companies(h)

    with h.api_client() as (api, _api_mod):
        # User B (first_name only) and User C (username fallback) create shared palettes in company 10
        h.as_user(users.b)
        h.request_payload = {"colors": ["#101010"], "name": "B Shared", "is_shared": True}
        res_b = api.upsert_my_company_palette(10)
        b_id = res_b["result"]["my_palette"]["id"]

        h.as_user(users.c)
        h.request_payload = {"colors": ["#202020"], "name": "C Shared", "is_shared": True}
        res_c = api.upsert_my_company_palette(10)
        c_id = res_c["result"]["my_palette"]["id"]

        # Distinct timestamps to verify updated_at.desc(), id.desc() ordering
        now = datetime(2026, 12, 2, 10, 0, 0, tzinfo=timezone.utc)
        row_b = h.session.query(h.ka.CompanyColorPalette).filter_by(id=b_id).one()
        row_c = h.session.query(h.ka.CompanyColorPalette).filter_by(id=c_id).one()
        row_b.updated_at = now
        row_c.updated_at = now + timedelta(minutes=5)
        h.session.commit()

        # User A views shared palettes and activates User B's palette
        h.as_user(users.a)
        res_a_get = api.get_company_palettes(10)
        shared = res_a_get["result"]["shared_palettes"]
        assert [p["id"] for p in shared] == [c_id, b_id]
        assert shared[0]["owner_name"] == "charlie_u"
        assert shared[1]["owner_name"] == "Bob"

        h.request_payload = {"palette_id": b_id}
        assert api.set_active_company_palette(10)["status"] == 200

        # User A creates own palette with activate=False -> active_palette_id stays b_id
        h.request_payload = {
            "colors": ["#303030"],
            "name": "A Draft",
            "is_shared": True,
            "activate": False,
        }
        res_a_put = api.upsert_my_company_palette(10)
        assert res_a_put["status"] == 200
        a_id = res_a_put["result"]["my_palette"]["id"]
        assert res_a_put["result"]["active_palette_id"] == b_id

        # User A deletes own palette while User B's palette is active -> A keeps b_id active
        res_a_del = api.delete_my_company_palette(10)
        assert res_a_del == {
            "status": 200,
            "result": {"deleted": True, "active_palette_id": b_id},
        }
        assert a_id != b_id

        # Deleting when none exists returns deleted=False and keeps active_palette_id=b_id
        h.reset_tracking()
        res_a_del_again = api.delete_my_company_palette(10)
        assert res_a_del_again == {
            "status": 200,
            "result": {"deleted": False, "active_palette_id": b_id},
        }
        assert h.commit_calls == 0

        # Now User B deletes B's palette (which both A and B had active) -> both reset to None
        h.as_user(users.b)
        assert api.delete_my_company_palette(10) == {
            "status": 200,
            "result": {"deleted": True, "active_palette_id": None},
        }
        h.as_user(users.a)
        assert api.get_company_palettes(10)["result"]["active_palette_id"] is None


def test_db_error_rollback_and_integrity_error_404():
    h = _PaletteEndpointHarness()
    users = _seed_users_and_companies(h)

    with h.api_client() as (api, api_mod):
        h.as_user(users.a)

        # GET: DB failure -> rollback + 500, 0 commits
        h.reset_tracking()
        orig_query = h.session.query
        h.session.query = MagicMock(side_effect=RuntimeError("db down"))
        try:
            res = api.get_company_palettes(10)
        finally:
            h.session.query = orig_query
        assert res == {"status": 500, "message": "Internal server error"}
        assert h.rollback_calls == 1
        assert h.commit_calls == 0

        # PUT /active/: IntegrityError during upsert -> rollback + 404
        h.reset_tracking()
        h.request_payload = {"colors": ["#112233"]}
        p_res = api.upsert_my_company_palette(10)
        p_id = p_res["result"]["my_palette"]["id"]

        h.reset_tracking()
        h.request_payload = {"palette_id": p_id}
        orig_upsert = api_mod._upsert_active_palette
        api_mod._upsert_active_palette = MagicMock(
            side_effect=IntegrityError("stmt", {}, Exception("fk violation"))
        )
        try:
            res_active = api.set_active_company_palette(10)
        finally:
            api_mod._upsert_active_palette = orig_upsert
        assert res_active == {"status": 404}
        assert h.rollback_calls == 1
        assert h.commit_calls == 0


def test_postgresql_dialect_paths_compile_cleanly():
    h = _PaletteEndpointHarness()
    users = _seed_users_and_companies(h)

    with h.api_client() as (api, api_mod):
        h.as_user(users.a)

        # Compile pg_insert for CompanyColorPalette and UserCompanyActivePalette
        palette_stmt = (
            postgresql.insert(h.ka.CompanyColorPalette)
            .values(
                company_id=10,
                owner_id=1,
                name="Brand",
                colors=["#112233"],
                is_shared=True,
            )
            .on_conflict_do_update(
                constraint="uq_company_color_palettes_company_owner",
                set_={
                    "name": "Brand",
                    "colors": ["#112233"],
                    "is_shared": True,
                },
            )
        )
        compiled_palette = str(
            palette_stmt.compile(dialect=postgresql.dialect())
        )
        assert "ON CONFLICT ON CONSTRAINT uq_company_color_palettes_company_owner DO UPDATE" in compiled_palette

        active_stmt = (
            postgresql.insert(h.ka.UserCompanyActivePalette)
            .values(user_id=1, company_id=10, palette_id=1)
            .on_conflict_do_update(
                index_elements=["user_id", "company_id"],
                set_={"palette_id": 1},
            )
        )
        compiled_active = str(active_stmt.compile(dialect=postgresql.dialect()))
        assert "ON CONFLICT (user_id, company_id) DO UPDATE" in compiled_active

        # Verify postgresql branch in PUT /mine/ and PUT /active/ calls pg_insert + with_for_update
        executed_stmts: list[object] = []
        orig_dialect_fn = api_mod._get_session_dialect_name
        orig_execute = h.session.execute

        def _capture_execute(stmt, *args, **kwargs):
            executed_stmts.append(stmt)
            # Re-route to sqlite insert so the in-memory sqlite DB still succeeds
            if "postgresql" in type(stmt).__module__:
                if stmt.table.name == "company_color_palettes":
                    h.session.add(
                        h.ka.CompanyColorPalette(
                            company_id=10,
                            owner_id=1,
                            name="PG Brand",
                            colors=["#AABBCC"],
                            is_shared=True,
                        )
                    )
                    h.session.flush()
                    return None
                if stmt.table.name == "user_company_active_palette":
                    row = (
                        h.session.query(h.ka.UserCompanyActivePalette)
                        .filter_by(user_id=1, company_id=10)
                        .first()
                    )
                    if row is None:
                        h.session.add(
                            h.ka.UserCompanyActivePalette(
                                user_id=1, company_id=10, palette_id=1
                            )
                        )
                    else:
                        row.palette_id = 1
                    h.session.flush()
                    return None
            return orig_execute(stmt, *args, **kwargs)

        api_mod._get_session_dialect_name = lambda _sess: "postgresql"
        h.session.execute = _capture_execute
        try:
            h.request_payload = {"colors": ["#AABBCC"], "name": "PG Brand", "is_shared": True}
            res = api.upsert_my_company_palette(10)
            assert res["status"] == 200
            pg_stmts = [
                s for s in executed_stmts if "postgresql" in type(s).__module__
            ]
            assert len(pg_stmts) == 2
            compiled_palette_sql = str(
                pg_stmts[0].compile(dialect=postgresql.dialect())
            )
            assert "updated_at = now()" in compiled_palette_sql
            assert "uq_company_color_palettes_company_owner" in compiled_palette_sql

            executed_stmts.clear()
            h.request_payload = {"palette_id": res["result"]["my_palette"]["id"]}
            res_active = api.set_active_company_palette(10)
            assert res_active == {"status": 200, "result": {"active_palette_id": 1}}
            pg_active_stmts = [
                s for s in executed_stmts if "postgresql" in type(s).__module__
            ]
            assert len(pg_active_stmts) == 1
            compiled_for_share = [
                str(s.compile(dialect=postgresql.dialect()))
                for s in executed_stmts
                if "postgresql" not in type(s).__module__
                and "company_color_palettes" in str(s)
            ]
            assert any("FOR SHARE" in sql for sql in compiled_for_share)
        finally:
            api_mod._get_session_dialect_name = orig_dialect_fn
            h.session.execute = orig_execute


def test_multi_company_isolation_and_stale_active_row_cleanup_on_get():
    h = _PaletteEndpointHarness()
    users = _seed_users_and_companies(h)

    with h.api_client() as (api, _api_mod):
        # User B belongs to both company 10 and company 20
        h.as_user(users.b)
        h.request_payload = {"colors": ["#111111"], "name": "B Comp 10", "is_shared": True}
        res_10 = api.upsert_my_company_palette(10)
        p10_id = res_10["result"]["my_palette"]["id"]

        h.request_payload = {"colors": ["#222222"], "name": "B Comp 20", "is_shared": False}
        res_20 = api.upsert_my_company_palette(20)
        p20_id = res_20["result"]["my_palette"]["id"]

        assert p10_id != p20_id
        assert api.get_company_palettes(10)["result"]["my_palette"]["name"] == "B Comp 10"
        assert api.get_company_palettes(20)["result"]["my_palette"]["name"] == "B Comp 20"

        # Inject a stale active_palette_id pointing to p20_id inside company 10 for user A
        h.session.add(
            h.ka.UserCompanyActivePalette(user_id=users.a.id, company_id=10, palette_id=p20_id)
        )
        h.session.commit()

        h.as_user(users.a)
        h.reset_tracking()
        res_a = api.get_company_palettes(10)
        assert res_a["result"]["active_palette_id"] is None
        assert h.commit_calls == 0


def test_migration_file_ast_and_upgrade_downgrade():
    mig_path = (
        REPO_ROOT
        / "superset/migrations/versions/2026-12-02_00-00_add_company_color_palettes.py"
    )
    src = mig_path.read_text(encoding="utf-8")
    tree = ast.parse(src)

    fn_names = {
        node.name for node in tree.body if isinstance(node, ast.FunctionDef)
    }
    assert {"upgrade", "downgrade"}.issubset(fn_names)

    mock_op = MagicMock()
    fake_alembic = types.ModuleType("alembic")
    fake_alembic.op = mock_op
    with _patched_sys_modules({"alembic": fake_alembic}):
        mod = _load_module_from_path(
            "superset_mig_add_company_color_palettes_under_test",
            "superset/migrations/versions/2026-12-02_00-00_add_company_color_palettes.py",
        )
        assert mod.revision == "add_company_color_palettes"
        assert mod.down_revision == "fact_folders_nullable_order"
        assert mod.SCHEMA == "extra_meta"

        mod.upgrade()
        created_tables = [c.args[0] for c in mock_op.create_table.call_args_list]
        assert created_tables == [
            "company_color_palettes",
            "user_company_active_palette",
        ]
        assert mock_op.create_index.call_count == 2
        created_indexes = [
            (c.args[:3], c.kwargs) for c in mock_op.create_index.call_args_list
        ]
        assert created_indexes == [
            (
                (
                    "ix_company_color_palettes_company_shared",
                    "company_color_palettes",
                    ["company_id", "is_shared"],
                ),
                {"schema": "extra_meta"},
            ),
            (
                (
                    "ix_user_company_active_palette_palette_id",
                    "user_company_active_palette",
                    ["palette_id"],
                ),
                {"schema": "extra_meta"},
            ),
        ]

        mod.downgrade()
        dropped_tables = [c.args[0] for c in mock_op.drop_table.call_args_list]
        assert dropped_tables == [
            "user_company_active_palette",
            "company_color_palettes",
        ]
        assert mock_op.drop_index.call_count == 2
        dropped_indexes = [
            (c.args[0], c.kwargs) for c in mock_op.drop_index.call_args_list
        ]
        assert dropped_indexes == [
            (
                "ix_user_company_active_palette_palette_id",
                {"table_name": "user_company_active_palette", "schema": "extra_meta"},
            ),
            (
                "ix_company_color_palettes_company_shared",
                {"table_name": "company_color_palettes", "schema": "extra_meta"},
            ),
        ]


def test_models_schema():
    h = _PaletteEndpointHarness()
    p_tbl = h.ka.CompanyColorPalette.__table__
    a_tbl = h.ka.UserCompanyActivePalette.__table__
    assert p_tbl.schema == "extra_meta"
    assert a_tbl.schema == "extra_meta"
    assert {c.name for c in p_tbl.columns} == {
        "id",
        "company_id",
        "owner_id",
        "name",
        "colors",
        "is_shared",
        "created_at",
        "updated_at",
    }
    assert {c.name for c in a_tbl.columns} == {
        "user_id",
        "company_id",
        "palette_id",
        "updated_at",
    }
    assert any(
        getattr(c, "name", None) == "uq_company_color_palettes_company_owner"
        for c in p_tbl.constraints
    )
    assert any(
        idx.name == "ix_company_color_palettes_company_shared"
        for idx in p_tbl.indexes
    )
    assert any(
        idx.name == "ix_user_company_active_palette_palette_id"
        for idx in a_tbl.indexes
    )
