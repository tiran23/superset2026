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
"""Add user custom selectors support

Revision ID: 8e1ba0cd9e2e
Revises: add_source_data_column
Create Date: 2025-11-20 14:02:09.130535

"""

# revision identifiers, used by Alembic.
revision = '8e1ba0cd9e2e'
down_revision = 'add_source_data_column'

from alembic import op
import sqlalchemy as sa


VALUE_TYPE_ENUM_NAME = 'usercustomselectorsvaluetype'
VALUE_TYPE_ENUM_SCHEMA = 'extra_meta'
VALUE_TYPE_ENUM_VALUES = (
    'MARKET',
    'MARKET_100',
    'PRODUCT',
    'PRODUCT_100',
    'PERIOD',
)

def upgrade():
    """Apply schema changes for user custom selectors support."""
    op.add_column(
        'add_role_settings',
        sa.Column(
            'limit_user_custom_selectors_owned',
            sa.Integer(),
            nullable=False,
            server_default=sa.text('0'),
        ),
        schema='extra_meta',
    )
    op.create_table(
        'user_custom_selectors',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column(
            'updated_at',
            sa.DateTime(),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.Column('company_id', sa.Integer(), nullable=False),
        sa.Column('owner_id', sa.Integer(), nullable=False),
        sa.Column('order_id', sa.Integer(), nullable=False),
        sa.Column(
            'is_shared',
            sa.Boolean(),
            server_default=sa.text('false'),
            nullable=False,
        ),
        sa.Column(
            'is_shared_internal',
            sa.Boolean(),
            server_default=sa.text('false'),
            nullable=False,
        ),
        sa.Column('selectors_value', sa.JSON(), nullable=False),
        sa.Column(
            'value_type',
            sa.Enum(
                *VALUE_TYPE_ENUM_VALUES,
                name=VALUE_TYPE_ENUM_NAME,
                schema=VALUE_TYPE_ENUM_SCHEMA,
            ),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ['company_id'],
            ['extra_meta.companies.id'],
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['order_id'],
            ['extra_meta.orders.id'],
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['owner_id'],
            ['ab_user.id'],
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint(
            'owner_id',
            'company_id',
            'order_id',
            'name',
            name='uq_user_custom_selectors_owner_company_order_name',
        ),
        schema='extra_meta',
    )


def downgrade():
    """Revert schema changes related to user custom selectors."""
    op.execute(f"DROP TYPE IF EXISTS {VALUE_TYPE_ENUM_SCHEMA}.{VALUE_TYPE_ENUM_NAME} CASCADE;")
    op.drop_table('user_custom_selectors', schema='extra_meta')
    op.drop_column(
        'add_role_settings',
        'limit_user_custom_selectors_owned',
        schema='extra_meta',
    )
    sa.Enum(
        *VALUE_TYPE_ENUM_VALUES,
        name=VALUE_TYPE_ENUM_NAME,
        schema=VALUE_TYPE_ENUM_SCHEMA,
    ).drop(op.get_bind(), checkfirst=True)
