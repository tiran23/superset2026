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
"""Alter release_notes table

Revision ID: alter_release_notes_table
Revises: add_release_notes_perm
Create Date: 2026-02-19 22:07:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = 'alter_release_notes_table'
down_revision = 'add_release_notes_perm'
branch_labels = None
depends_on = None


SCHEMA = "extra_meta"
TABLE_NAME = "release_notes"


def upgrade():
    op.alter_column(
        TABLE_NAME,
        column_name="contet",
        new_column_name="content",
        existing_type=sa.Text(),
        existing_nullable=True,
        schema=SCHEMA,
    )


def downgrade():
    op.alter_column(
        TABLE_NAME,
        column_name="content",
        new_column_name="contet",
        existing_type=sa.Text(),
        existing_nullable=True,
        schema=SCHEMA,
    )

