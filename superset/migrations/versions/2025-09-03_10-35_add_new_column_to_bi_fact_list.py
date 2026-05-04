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
"""add new column to bi_fact_list

Revision ID: add_new_column_bi_fact
Revises: 86b80f23cb73
Create Date: 2025-09-03 10:35:00.000000

"""

# revision identifiers, used by Alembic.
revision = 'add_new_column_bi_fact'
down_revision = '86b80f23cb73'

from alembic import op
import sqlalchemy as sa


def upgrade():
    """Add calc_rule_sql_parsed column to bi_fact_list table and make id autoincrement"""
    op.add_column(
        'bi_fact_list',
        sa.Column('calc_rule_sql_parsed', sa.Text(), nullable=True),
        schema='extra_meta'
    )

    op.execute("""
        CREATE SEQUENCE IF NOT EXISTS extra_meta.bi_fact_list_id_seq
        OWNED BY extra_meta.bi_fact_list.id
    """)

    op.execute("""
        ALTER TABLE extra_meta.bi_fact_list
        ALTER COLUMN id SET DEFAULT nextval('extra_meta.bi_fact_list_id_seq')
    """)

    op.execute("""
        SELECT setval(
            'extra_meta.bi_fact_list_id_seq',
            COALESCE((SELECT MAX(id) FROM extra_meta.bi_fact_list), 1)
        )
    """)


def downgrade():
    """Remove calc_rule_sql_parsed and drop id autoincrement"""
    op.drop_column('bi_fact_list', 'calc_rule_sql_parsed', schema='extra_meta')

    op.execute("""
        ALTER TABLE extra_meta.bi_fact_list
        ALTER COLUMN id DROP DEFAULT
    """)

    op.execute("DROP SEQUENCE IF EXISTS extra_meta.bi_fact_list_id_seq")
