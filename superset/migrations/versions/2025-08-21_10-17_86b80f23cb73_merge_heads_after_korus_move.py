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
"""merge heads after korus move

Revision ID: 86b80f23cb73
Revises: ('extra_meta_move_schema_20250820',)
Create Date: 2025-08-21 10:17:27.898590

"""

revision = '86b80f23cb73'
down_revision = ('extra_meta_move_schema_20250820',)


from alembic import op
import sqlalchemy as sa


def upgrade():
    pass


def downgrade():
    pass
