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
"""add_sequence_compaction_functions

Revision ID: f4cadc5e11b4
Revises: dashboard_description_20251001
Create Date: 2025-10-01 12:51:28.004054

"""

# revision identifiers, used by Alembic.
revision = 'f4cadc5e11b4'
down_revision = 'dashboard_description_20251001'

from alembic import op


def upgrade():
    """
    This migration creates two helper functions and a trigger to keep the
    PostgreSQL sequence `extra_meta.bi_fact_list_id_seq` in sync with the
    current maximum `id` in `extra_meta.bi_fact_list`, especially after
    deletions. Without this, the sequence can drift below the actual max(id),
    causing primary key conflicts on subsequent inserts. The trigger runs after
    DELETE statements to realign the sequence automatically, and the migration
    performs an initial alignment once during upgrade.
    """
    op.execute("""
        CREATE OR REPLACE FUNCTION extra_meta.compact_bi_fact_list_seq()
        RETURNS void AS $$
        DECLARE
            max_id INTEGER;
        BEGIN
            SELECT COALESCE(MAX(id), 0) INTO max_id 
            FROM extra_meta.bi_fact_list;
            IF max_id = 0 THEN
                PERFORM setval('extra_meta.bi_fact_list_id_seq', 1, false);
            ELSE
                PERFORM setval('extra_meta.bi_fact_list_id_seq', max_id);
            END IF;
        END;
        $$ LANGUAGE plpgsql;
    """)
    op.execute("""
        CREATE OR REPLACE FUNCTION extra_meta.trigger_compact_bi_fact_list_seq()
        RETURNS trigger AS $$
        BEGIN
            PERFORM extra_meta.compact_bi_fact_list_seq();
            RETURN OLD;
        END;
        $$ LANGUAGE plpgsql;
    """)
    op.execute("""
        CREATE TRIGGER compact_bi_fact_list_seq_trigger
        AFTER DELETE ON extra_meta.bi_fact_list
        FOR EACH STATEMENT
        EXECUTE FUNCTION extra_meta.trigger_compact_bi_fact_list_seq();
    """)
    op.execute("SELECT extra_meta.compact_bi_fact_list_seq()")


def downgrade():
    """Remove sequence compaction functions and trigger"""

    op.execute("DROP TRIGGER IF EXISTS compact_bi_fact_list_seq_trigger ON extra_meta.bi_fact_list")
    op.execute("DROP FUNCTION IF EXISTS extra_meta.trigger_compact_bi_fact_list_seq()")
    op.execute("DROP FUNCTION IF EXISTS extra_meta.compact_bi_fact_list_seq()")
