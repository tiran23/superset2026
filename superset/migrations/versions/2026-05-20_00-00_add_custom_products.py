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
"""Add custom products support

Revision ID: add_custom_products
Revises: create_period_map_table
Create Date: 2026-05-20 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.orm import Session
from sqlalchemy.dialects import postgresql

from superset.extensions import security_manager

revision = 'add_custom_products'
down_revision = 'create_period_map_table'
branch_labels = None
depends_on = None

SCHEMA = "extra_meta"


def upgrade():
    # чистим если было создано руками
    op.execute("DROP TABLE IF EXISTS extra_meta.custom_products")
    op.execute("DROP TYPE IF EXISTS extra_meta.customproductsvaluetype")

    # 1. создаём таблицу custom_products (sa.Enum сам создаст тип customproductsvaluetype)
    op.create_table(
        "custom_products",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("company_id", sa.Integer(), sa.ForeignKey(f"{SCHEMA}.companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("ab_user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("order_id", sa.BigInteger(), sa.ForeignKey(f"{SCHEMA}.orders.id", ondelete="CASCADE"), nullable=False),
        sa.Column(
            "product_base_type",
            sa.Enum("basic", "advanced", name="customproductsvaluetype", schema=SCHEMA),
            nullable=False
        ),
        sa.Column("is_shared", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("is_shared_internal", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("dynamic_value", postgresql.JSON(), nullable=True),
        sa.Column("static_value", postgresql.JSON(), nullable=True),
        sa.UniqueConstraint(
            "owner_id", "company_id", "order_id", "name", "product_base_type",
            name="uq_custom_products_owner_company_order_name_product_base_type"
        ),
        schema=SCHEMA,
    )

    # 2. добавляем колонку лимита в add_role_settings
    op.add_column(
        "add_role_settings",
        sa.Column("limit_custom_products_owned", sa.Integer(), nullable=False, server_default="0"),
        schema=SCHEMA,
    )

    # 3. добавляем пермишены для CustomProductsList
    bind = op.get_bind()
    session = Session(bind=bind)

    try:
        for permission_name in ["can_read", "can_write", "can_patch", "can_edit_custom_products"]:
            permission = session.query(security_manager.permission_model).filter_by(name=permission_name).first()
            if not permission:
                permission = security_manager.permission_model(name=permission_name)
                session.add(permission)
                session.flush()

        view_menu = session.query(security_manager.viewmenu_model).filter_by(name="CustomProductsList").first()
        if not view_menu:
            view_menu = security_manager.viewmenu_model(name="CustomProductsList")
            session.add(view_menu)
            session.flush()

        for permission_name in ["can_read", "can_write", "can_patch", "can_edit_custom_products"]:
            permission = session.query(security_manager.permission_model).filter_by(name=permission_name).first()
            pvm = session.query(security_manager.permissionview_model).filter(
                security_manager.permissionview_model.permission_id == permission.id,
                security_manager.permissionview_model.view_menu_id == view_menu.id
            ).first()
            if not pvm:
                pvm = security_manager.permissionview_model(
                    permission_id=permission.id,
                    view_menu_id=view_menu.id
                )
                session.add(pvm)

        session.flush()

        admin_role = session.query(security_manager.role_model).filter(
            security_manager.role_model.name == "Admin"
        ).first()

        if admin_role:
            pvms = session.query(security_manager.permissionview_model).filter(
                security_manager.permissionview_model.view_menu_id == view_menu.id
            ).all()
            for pvm in pvms:
                if pvm not in admin_role.permissions:
                    admin_role.permissions.append(pvm)

        session.commit()

    except Exception as e:
        session.rollback()
        raise e
    finally:
        session.close()


def downgrade():
    bind = op.get_bind()
    session = Session(bind=bind)

    try:
        admin_role = session.query(security_manager.role_model).filter(
            security_manager.role_model.name == "Admin"
        ).first()

        if admin_role:
            pvms = session.query(security_manager.permissionview_model).filter(
                security_manager.permissionview_model.view_menu.has(name="CustomProductsList")
            ).all()
            for pvm in pvms:
                if pvm in admin_role.permissions:
                    admin_role.permissions.remove(pvm)
            session.flush()

        pvms = session.query(security_manager.permissionview_model).filter(
            security_manager.permissionview_model.view_menu.has(name="CustomProductsList")
        ).all()
        for pvm in pvms:
            session.delete(pvm)
        session.flush()

        view_menu = session.query(security_manager.viewmenu_model).filter_by(name="CustomProductsList").first()
        if view_menu:
            session.delete(view_menu)
        session.flush()

        custom_permission = session.query(security_manager.permission_model).filter_by(name="can_edit_custom_products").first()
        if custom_permission:
            session.delete(custom_permission)

        session.commit()

    except Exception as e:
        session.rollback()
        raise e
    finally:
        session.close()

    op.drop_column("add_role_settings", "limit_custom_products_owned", schema=SCHEMA)
    op.drop_table("custom_products", schema=SCHEMA)
    op.execute("DROP TYPE IF EXISTS extra_meta.customproductsvaluetype")
