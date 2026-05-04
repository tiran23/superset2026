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
"""Additional objects for PMM

Revision ID: 20250703_01
Revises: 17fcea065655
Create Date: 2025-07-03 15:26:20.574063

"""

# revision identifiers, used by Alembic.
revision = '20250703_01'
down_revision = '17fcea065655'

from alembic import op
import sqlalchemy as sa


def upgrade():
    sql = """
    CREATE TABLE IF NOT EXISTS public.companies (
        id int4 NOT NULL,
        "name" text NOT NULL,
        CONSTRAINT company_name_key UNIQUE (name),
        CONSTRAINT company_pkey PRIMARY KEY (id)
    );


    CREATE TABLE IF NOT EXISTS public.ext_int_users (
        id int4 NOT NULL,
        is_external bool NULL,
        CONSTRAINT ext_int_users_pkey PRIMARY KEY (id)
    );

    ALTER TABLE public.ext_int_users ADD CONSTRAINT ext_int_users_user_id_fkey FOREIGN KEY (id) REFERENCES public.ab_user(id) ON DELETE CASCADE;

    CREATE TABLE public.orders (
        id int4 NOT NULL,
        "name" text NOT NULL,
        is_actual bool NOT NULL,
        id_company int4 NULL,
        CONSTRAINT orders_name_key UNIQUE (name),
        CONSTRAINT orders_pkey PRIMARY KEY (id)
    );

    ALTER TABLE public.orders ADD CONSTRAINT orders_company_id_fkey FOREIGN KEY (id_company) REFERENCES public.companies(id) ON DELETE CASCADE;

    CREATE TABLE IF NOT EXISTS public.lnk_role_company (
        id_role int4 NOT NULL,
        id_company int4 NOT NULL,
        CONSTRAINT lnk_role_company_pkey PRIMARY KEY (id_role, id_company)
    );

    CREATE TABLE public.lnk_dashboard_orders (
        id_dashboard int4 NOT NULL,
        id_order int4 NOT NULL,
        CONSTRAINT lnk_dashboard_orders_pkey PRIMARY KEY (id_dashboard, id_order)
    );    

    CREATE TABLE IF NOT EXISTS public.lnk_user_company (
        id_user int4 NOT NULL,
        id_company int4 NOT NULL,
        CONSTRAINT lnk_user_company_pkey PRIMARY KEY (id_user, id_company)
    );

    ALTER TABLE public.lnk_dashboard_orders ADD CONSTRAINT lnk_dashboard_orders_id_dashboard_fkey FOREIGN KEY (id_dashboard) REFERENCES public.dashboards(id) ON DELETE CASCADE;
    ALTER TABLE public.lnk_dashboard_orders ADD CONSTRAINT lnk_dashboard_orders_id_order_fkey FOREIGN KEY (id_order) REFERENCES public.orders(id) ON DELETE CASCADE;

    ALTER TABLE public.lnk_role_company ADD CONSTRAINT lnk_role_company_company_id_fkey FOREIGN KEY (id_company) REFERENCES public.companies(id) ON DELETE CASCADE;
    ALTER TABLE public.lnk_role_company ADD CONSTRAINT lnk_role_company_role_id_fkey FOREIGN KEY (id_role) REFERENCES public.ab_role(id) ON DELETE CASCADE;


    ALTER TABLE public.lnk_user_company ADD CONSTRAINT lnk_user_company_company_id_fkey FOREIGN KEY (id_company) REFERENCES public.companies(id) ON DELETE CASCADE;
    ALTER TABLE public.lnk_user_company ADD CONSTRAINT lnk_user_company_user_id_fkey FOREIGN KEY (id_user) REFERENCES public.ab_user(id) ON DELETE CASCADE;
    """
    op.execute(sql)


def downgrade():
    sql = """
    drop table if exists public.lnk_user_company cascade;
    drop table if exists public.lnk_role_company cascade;
    drop table if exists public.orders cascade;
    drop table if exists public.ext_int_users cascade;
    drop table if exists public.companies cascade;
    drop table if exists public.lnk_dashboard_orders cascade;
    """
