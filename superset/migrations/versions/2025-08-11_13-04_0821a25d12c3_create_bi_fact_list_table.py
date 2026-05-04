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
"""create bi_fact_list table

Revision ID: 0821a25d12c3
Revises: 20250703_01
Create Date: 2025-08-11 13:04:22.922417

"""

revision = '0821a25d12c3'
down_revision = '20250703_01'

from alembic import op
import sqlalchemy as sa


def upgrade():
    from sqlalchemy import inspect
    conn = op.get_bind()
    inspector = inspect(conn)
    
    if 'bi_fact_list' not in inspector.get_table_names():
        op.create_table(
            "bi_fact_list",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("ext_code", sa.Text(), primary_key=True, nullable=False),
            sa.Column("sdesc", sa.Text(), nullable=False),
            sa.Column("ldesc", sa.Text(), nullable=False),
            sa.Column("sdesc_ru", sa.Text(), nullable=True),
            sa.Column("ldesc_ru", sa.Text(), nullable=True),
            sa.Column("calc_rule", sa.Text(), nullable=False),
            sa.Column("calc_rule_ru", sa.Text(), nullable=False),
            sa.Column("calc_rule_ecode", sa.Text(), nullable=False),
            sa.Column("calc_rule_sql", sa.Text(), nullable=False),
            sa.Column("fact_type", sa.Text(), nullable=True),
            sa.Column("definition", sa.Text(), nullable=True),
            sa.Column("aggr_prd", sa.Text(), nullable=True),
            sa.Column("aggr_pos", sa.Text(), nullable=True),
            sa.Column("aggr_mas", sa.Text(), nullable=True),
        )
        print("bi_fact_list table created successfully")
    else:
        print("bi_fact_list table already exists, skipping creation")

def downgrade():
    op.drop_table("bi_fact_list")
