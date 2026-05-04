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
"""Create period_map table

Revision ID: create_period_map_table
Revises: migrate_order_int4_to_int8
Create Date: 2026-04-09 13:35:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = 'create_period_map_table'
down_revision = 'migrate_order_int4_to_int8'
branch_labels = None
depends_on = None

SCHEMA = "extra_meta"


def upgrade():
    """Create period_map table."""
    op.create_table(
        "period_map",
        sa.Column("id", sa.Integer(), nullable=False, autoincrement=True),
        sa.Column("alias", sa.String(255), nullable=True),
        sa.Column("period_variant", sa.String(1000), nullable=False),
        sa.Column("period_value", sa.String(1000), nullable=False),
        sa.Column("comparison_period_value", sa.String(1000), nullable=False),
        sa.Column("use_alias", sa.Boolean(), nullable=False, default=False, server_default="false"),
        sa.Column("use_last_period_date", sa.Boolean(), nullable=False, default=False, server_default="false"),
        sa.Column("use_label", sa.Boolean(), nullable=False, default=False, server_default="false"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "alias",
            "period_variant",
            "period_value",
            "comparison_period_value",
            "use_alias",
            "use_last_period_date",
            "use_label",
            name="uq_period_map_all_columns"
        ),
        schema=SCHEMA,
    )


def downgrade():
    """Drop period_map table."""
    op.drop_table("period_map", schema=SCHEMA)