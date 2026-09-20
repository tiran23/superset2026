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
"""Add show_estimation_mark column to bi_fact_list table

Revision ID: add_show_estimation_mark_column
Revises: add_user_favorites_tables
Create Date: 2026-07-29 00:00:00.000000
"""

# revision identifiers, used by Alembic.
revision = "add_show_estimation_mark_column"
down_revision = "add_user_favorites_tables"

from alembic import op
import sqlalchemy as sa


def upgrade() -> None:
    """Add show_estimation_mark column to extra_meta.bi_fact_list table."""
    op.execute("ALTER TABLE extra_meta.bi_fact_list DROP COLUMN IF EXISTS show_estimation_mark")
    op.add_column(
        "bi_fact_list",
        sa.Column("show_estimation_mark", sa.Boolean(), nullable=False, server_default=sa.false()),
        schema="extra_meta",
    )


def downgrade() -> None:
    """Remove show_estimation_mark column from extra_meta.bi_fact_list table."""
    op.drop_column(
        "bi_fact_list",
        "show_estimation_mark",
        schema="extra_meta",
    )
