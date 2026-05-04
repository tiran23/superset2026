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
"""Make bi_fact_list fields nullable
Revision ID: make_bi_fact_nullable
Revises: add_chapter_order_role_links
Create Date: 2025-10-29 16:05:00.000000
"""

# revision identifiers, used by Alembic.
revision = 'make_bi_fact_nullable'
down_revision = 'add_chapter_order_role_links'

from alembic import op
import sqlalchemy as sa


def upgrade():
    """
    Make specified fields in bi_fact_list table nullable.
    Keep ext_code, fact_type, calc_rule_sql, sdesc_ru as required.
    """
    op.execute("""
        UPDATE extra_meta.bi_fact_list 
        SET sdesc_ru = '' 
        WHERE sdesc_ru IS NULL
    """)
    op.execute("""
        UPDATE extra_meta.bi_fact_list 
        SET fact_type = 'Базовый' 
        WHERE fact_type IS NULL
    """)
    op.alter_column(
        'bi_fact_list',
        'sdesc',
        existing_type=sa.Text(),
        nullable=True,
        schema='extra_meta'
    )
    op.alter_column(
        'bi_fact_list',
        'ldesc',
        existing_type=sa.Text(),
        nullable=True,
        schema='extra_meta'
    )
    op.alter_column(
        'bi_fact_list',
        'sdesc_ru',
        existing_type=sa.Text(),
        nullable=False,
        schema='extra_meta'
    )
    op.alter_column(
        'bi_fact_list',
        'calc_rule',
        existing_type=sa.Text(),
        nullable=True,
        schema='extra_meta'
    )
    op.alter_column(
        'bi_fact_list',
        'calc_rule_ru',
        existing_type=sa.Text(),
        nullable=True,
        schema='extra_meta'
    )
    op.alter_column(
        'bi_fact_list',
        'calc_rule_ecode',
        existing_type=sa.Text(),
        nullable=True,
        schema='extra_meta'
    )
    op.alter_column(
        'bi_fact_list',
        'fact_type',
        existing_type=sa.Text(),
        nullable=False,
        schema='extra_meta'
    )


def downgrade():
    """
    Revert changes - restore original nullable status for modified fields.
    """
    op.alter_column(
        'bi_fact_list',
        'fact_type',
        existing_type=sa.Text(),
        nullable=True,
        schema='extra_meta'
    )
    op.alter_column(
        'bi_fact_list',
        'calc_rule_ecode',
        existing_type=sa.Text(),
        nullable=False,
        schema='extra_meta'
    )
    op.alter_column(
        'bi_fact_list',
        'calc_rule_ru',
        existing_type=sa.Text(),
        nullable=False,
        schema='extra_meta'
    )
    op.alter_column(
        'bi_fact_list',
        'calc_rule',
        existing_type=sa.Text(),
        nullable=False,
        schema='extra_meta'
    )
    op.alter_column(
        'bi_fact_list',
        'sdesc_ru',
        existing_type=sa.Text(),
        nullable=True,
        schema='extra_meta'
    )
    op.alter_column(
        'bi_fact_list',
        'ldesc',
        existing_type=sa.Text(),
        nullable=False,
        schema='extra_meta'
    )
    op.alter_column(
        'bi_fact_list',
        'sdesc',
        existing_type=sa.Text(),
        nullable=False,
        schema='extra_meta'
    )
