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
"""Create release_notes table

Revision ID: create_release_notes_table
Revises: add_value_type_to_uq_constraint
Create Date: 2026-01-26 14:16:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = 'create_release_notes_table'
down_revision = 'add_value_type_to_uq_constraint'
branch_labels = None
depends_on = None


SCHEMA = "extra_meta"
TABLE_NAME = "release_notes"


def upgrade():
    op.create_table(
        TABLE_NAME,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("release_date", sa.DateTime(), nullable=False),
        sa.Column("contet", sa.Text(), nullable=True),
        sa.Column("v_major", sa.Integer(), nullable=False),
        sa.Column("v_minor", sa.Integer(), nullable=False),
        sa.Column("v_patch", sa.Integer(), nullable=False),
        sa.Column("v_suffix", sa.String(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "v_major", "v_minor", "v_patch", "v_suffix",
            name="uq_v_major_v_minor_v_patch_v_suffix"
        ),
        schema=SCHEMA,
    )


def downgrade():
    op.drop_table(TABLE_NAME, schema=SCHEMA)

