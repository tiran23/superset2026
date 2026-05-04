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
"""Migrate order id columns from int4 to int8

Revision ID: migrate_order_int4_to_int8
Revises: alter_release_notes_table
Create Date: 2026-03-16 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = 'migrate_order_int4_to_int8'
down_revision = 'alter_release_notes_table'
branch_labels = None
depends_on = None

SCHEMA = "extra_meta"


def upgrade():
    # 1. Primary key: orders.id
    op.alter_column(
        "orders",
        "id",
        existing_type=sa.Integer(),
        type_=sa.BigInteger(),
        schema=SCHEMA,
    )

    # 2. FK: user_selectors.order_id -> orders.id
    op.alter_column(
        "user_selectors",
        "order_id",
        existing_type=sa.Integer(),
        type_=sa.BigInteger(),
        existing_nullable=False,
        schema=SCHEMA,
    )

    # 3. FK: user_custom_selectors.order_id -> orders.id
    op.alter_column(
        "user_custom_selectors",
        "order_id",
        existing_type=sa.Integer(),
        type_=sa.BigInteger(),
        existing_nullable=False,
        schema=SCHEMA,
    )

    # 4. FK: lnk_dashboard_orders.id_order -> orders.id
    op.alter_column(
        "lnk_dashboard_orders",
        "id_order",
        existing_type=sa.Integer(),
        type_=sa.BigInteger(),
        existing_nullable=False,
        schema=SCHEMA,
    )

    # 5. FK: lnk_chapter_order.id_order -> orders.id
    op.alter_column(
        "lnk_chapter_order",
        "id_order",
        existing_type=sa.Integer(),
        type_=sa.BigInteger(),
        existing_nullable=False,
        schema=SCHEMA,
    )


def downgrade():
    op.alter_column(
        "lnk_chapter_order",
        "id_order",
        existing_type=sa.BigInteger(),
        type_=sa.Integer(),
        existing_nullable=False,
        schema=SCHEMA,
    )

    op.alter_column(
        "lnk_dashboard_orders",
        "id_order",
        existing_type=sa.BigInteger(),
        type_=sa.Integer(),
        existing_nullable=False,
        schema=SCHEMA,
    )

    op.alter_column(
        "user_custom_selectors",
        "order_id",
        existing_type=sa.BigInteger(),
        type_=sa.Integer(),
        existing_nullable=False,
        schema=SCHEMA,
    )

    op.alter_column(
        "user_selectors",
        "order_id",
        existing_type=sa.BigInteger(),
        type_=sa.Integer(),
        existing_nullable=False,
        schema=SCHEMA,
    )

    op.alter_column(
        "orders",
        "id",
        existing_type=sa.BigInteger(),
        type_=sa.Integer(),
        schema=SCHEMA,
    )
