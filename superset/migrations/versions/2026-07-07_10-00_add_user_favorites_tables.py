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
"""Избранные компании и ордера пользователя (NIQ-978)

Revision ID: add_user_favorites_tables
Revises: add_custom_products
Create Date: 2026-07-07 10:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

revision = 'add_user_favorites_tables'
down_revision = 'add_custom_products'
branch_labels = None
depends_on = None

SCHEMA = "extra_meta"


def upgrade():
    # чистим если было создано руками
    op.execute(f"DROP TABLE IF EXISTS {SCHEMA}.lnk_user_f_company")
    op.execute(f"DROP TABLE IF EXISTS {SCHEMA}.lnk_user_f_order")

    op.create_table(
        "lnk_user_f_company",
        sa.Column("id_user", sa.Integer(), sa.ForeignKey("ab_user.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("id_company", sa.Integer(), sa.ForeignKey(f"{SCHEMA}.companies.id", ondelete="CASCADE"), primary_key=True),
        schema=SCHEMA,
    )

    op.create_table(
        "lnk_user_f_order",
        sa.Column("id_user", sa.Integer(), sa.ForeignKey("ab_user.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("id_order", sa.BigInteger(), sa.ForeignKey(f"{SCHEMA}.orders.id", ondelete="CASCADE"), primary_key=True),
        schema=SCHEMA,
    )


def downgrade():
    op.drop_table("lnk_user_f_order", schema=SCHEMA)
    op.drop_table("lnk_user_f_company", schema=SCHEMA)
