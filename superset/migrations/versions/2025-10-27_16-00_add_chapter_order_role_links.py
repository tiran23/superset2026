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
"""Add lnk_chapter_order and lnk_role_chapter tables

Revision ID: a1b2c3d4e5f6
Revises: add_cascade_delete_fk
Create Date: 2025-10-27 16:00:00.000000

"""

# revision identifiers, used by Alembic.
revision = 'add_chapter_order_role_links'
down_revision = 'add_cascade_delete_fk'

from alembic import op
import sqlalchemy as sa


def upgrade():
    # Create lnk_chapter_order table
    op.create_table('lnk_chapter_order',
    sa.Column('id_chapter', sa.Integer(), nullable=False),
    sa.Column('id_order', sa.Integer(), nullable=False),
    sa.Column('enabled', sa.Boolean(), nullable=True),
    sa.ForeignKeyConstraint(['id_chapter'], ['extra_meta.chapters.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['id_order'], ['extra_meta.orders.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id_chapter', 'id_order'),
    schema='extra_meta'
    )
    op.create_index('idx_lnk_chapter_order_chapter', 'lnk_chapter_order', ['id_chapter'], schema='extra_meta')
    op.create_index('idx_lnk_chapter_order_order', 'lnk_chapter_order', ['id_order'], schema='extra_meta')

    # Create lnk_role_chapter table
    op.create_table('lnk_role_chapter',
    sa.Column('id_role', sa.Integer(), nullable=False),
    sa.Column('id_chapter', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['id_role'], ['ab_role.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['id_chapter'], ['extra_meta.chapters.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id_role', 'id_chapter'),
    schema='extra_meta'
    )
    op.create_index('idx_lnk_role_chapter_role', 'lnk_role_chapter', ['id_role'], schema='extra_meta')
    op.create_index('idx_lnk_role_chapter_chapter', 'lnk_role_chapter', ['id_chapter'], schema='extra_meta')


def downgrade():
    op.drop_index('idx_lnk_role_chapter_chapter', table_name='lnk_role_chapter', schema='extra_meta')
    op.drop_index('idx_lnk_role_chapter_role', table_name='lnk_role_chapter', schema='extra_meta')
    op.drop_table('lnk_role_chapter', schema='extra_meta')
    
    op.drop_index('idx_lnk_chapter_order_order', table_name='lnk_chapter_order', schema='extra_meta')
    op.drop_index('idx_lnk_chapter_order_chapter', table_name='lnk_chapter_order', schema='extra_meta')
    op.drop_table('lnk_chapter_order', schema='extra_meta')

