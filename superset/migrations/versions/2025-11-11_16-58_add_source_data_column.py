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
"""Add source_data_column to bi_fact_list table

Revision ID: add_source_data_column
Revises: make_bi_fact_nullable
Create Date: 2025-11-11 16:58:00.000000
"""

# revision identifiers, used by Alembic.
revision = "add_source_data_column"
down_revision = "make_bi_fact_nullable"

from alembic import op
import sqlalchemy as sa


def upgrade() -> None:
    """Add source_data_column to extra_meta.bi_fact_list table."""
    op.add_column(
        "bi_fact_list",
        sa.Column("source_data_column", sa.Text(), nullable=True),
        schema="extra_meta",
    )
    op.execute("""
        UPDATE extra_meta.bi_fact_list
        SET source_data_column = ext_code
        WHERE source_data_column IS null and fact_type = 'Базовый';
    """)



def downgrade() -> None:
    """Remove source_data_column from extra_meta.bi_fact_list table."""
    op.drop_column(
        "bi_fact_list",
        "source_data_column",
        schema="extra_meta",
    )

