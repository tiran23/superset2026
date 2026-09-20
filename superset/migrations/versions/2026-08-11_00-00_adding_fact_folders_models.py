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
"""Add fact_folders and lnk_fact_fact_folder tables

Revision ID: adding_fact_folders_models
Revises: add_company_name_sso_column
Create Date: 2026-08-10 00:00:00.000000
"""

# revision identifiers, used by Alembic.
revision = "adding_fact_folders_models"
down_revision = "add_company_name_sso_column"

from alembic import op
import sqlalchemy as sa

SCHEMA_NAME = "extra_meta"

def upgrade() -> None:
    op.execute(f"DROP TABLE IF EXISTS {SCHEMA_NAME}.lnk_fact_fact_folder")
    op.execute(f"DROP TABLE IF EXISTS {SCHEMA_NAME}.fact_folders")

    op.create_table(
        "fact_folders",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "parent_id",
            sa.Integer(),
            sa.ForeignKey(f"{SCHEMA_NAME}.fact_folders.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        schema=SCHEMA_NAME,
    )

    op.create_table(
        "lnk_fact_fact_folder",
        sa.Column(
            "ext_code",
            sa.String(),
            sa.ForeignKey(f"{SCHEMA_NAME}.bi_fact_list.ext_code", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "id_folder",
            sa.Integer(),
            sa.ForeignKey(f"{SCHEMA_NAME}.fact_folders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("display_order", sa.Integer(), nullable=False),
        schema=SCHEMA_NAME,
    )


def downgrade() -> None:
    op.execute(f"DROP TABLE IF EXISTS {SCHEMA_NAME}.lnk_fact_fact_folder")
    op.execute(f"DROP TABLE IF EXISTS {SCHEMA_NAME}.fact_folders")
