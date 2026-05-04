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
"""Add value_type to user_custom_selectors unique constraint

Revision ID: add_value_type_to_uq_constraint
Revises: add_user_custom_sel_perm
Create Date: 2025-12-19 17:14:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = 'add_value_type_to_uq_constraint'
down_revision = 'add_user_custom_sel_perm'
branch_labels = None
depends_on = None


def upgrade():
    """Add value_type to unique constraint on user_custom_selectors table"""
    # Drop the old unique constraint
    op.drop_constraint(
        'uq_user_custom_selectors_owner_company_order_name',
        'user_custom_selectors',
        type_='unique',
        schema='extra_meta'
    )
    
    # Create new unique constraint with value_type
    op.create_unique_constraint(
        'uq_user_custom_selectors_owner_company_order_name_value_type',
        'user_custom_selectors',
        ['owner_id', 'company_id', 'order_id', 'name', 'value_type'],
        schema='extra_meta'
    )


def downgrade():
    """Revert unique constraint to exclude value_type"""
    # Drop the new unique constraint
    op.drop_constraint(
        'uq_user_custom_selectors_owner_company_order_name_value_type',
        'user_custom_selectors',
        type_='unique',
        schema='extra_meta'
    )
    
    # Recreate the old unique constraint without value_type
    op.create_unique_constraint(
        'uq_user_custom_selectors_owner_company_order_name',
        'user_custom_selectors',
        ['owner_id', 'company_id', 'order_id', 'name'],
        schema='extra_meta'
    )

