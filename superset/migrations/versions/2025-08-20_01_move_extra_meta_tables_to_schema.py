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
"""Move extra_meta domain tables into dedicated schema

Revision ID: extra_meta_move_schema_20250820
Revises: abc123def456
Create Date: 2025-08-20 10:00:00.000000

"""

# revision identifiers, used by Alembic.
revision = 'extra_meta_move_schema_20250820'
down_revision = 'abc123def456'

from alembic import op


def upgrade():
    op.execute(
        """
        CREATE SCHEMA IF NOT EXISTS extra_meta;

        DO $$
        BEGIN
          -- companies
          IF EXISTS (
            SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'companies'
          ) AND NOT EXISTS (
            SELECT 1 FROM pg_tables WHERE schemaname = 'extra_meta' AND tablename = 'companies'
          ) THEN
            ALTER TABLE IF EXISTS public.orders DROP CONSTRAINT IF EXISTS orders_company_id_fkey;
            ALTER TABLE IF EXISTS public.lnk_role_company DROP CONSTRAINT IF EXISTS lnk_role_company_company_id_fkey;
            ALTER TABLE IF EXISTS public.lnk_user_company DROP CONSTRAINT IF EXISTS lnk_user_company_company_id_fkey;
            ALTER TABLE public.companies SET SCHEMA extra_meta;
          END IF;

          -- orders
          IF EXISTS (
            SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'orders'
          ) AND NOT EXISTS (
            SELECT 1 FROM pg_tables WHERE schemaname = 'extra_meta' AND tablename = 'orders'
          ) THEN
            ALTER TABLE IF EXISTS public.lnk_dashboard_orders DROP CONSTRAINT IF EXISTS lnk_dashboard_orders_id_order_fkey;
            ALTER TABLE public.orders SET SCHEMA extra_meta;
          END IF;

          -- lnk_role_company
          IF EXISTS (
            SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'lnk_role_company'
          ) AND NOT EXISTS (
            SELECT 1 FROM pg_tables WHERE schemaname = 'extra_meta' AND tablename = 'lnk_role_company'
          ) THEN
            ALTER TABLE public.lnk_role_company SET SCHEMA extra_meta;
          END IF;

          -- lnk_user_company
          IF EXISTS (
            SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'lnk_user_company'
          ) AND NOT EXISTS (
            SELECT 1 FROM pg_tables WHERE schemaname = 'extra_meta' AND tablename = 'lnk_user_company'
          ) THEN
            ALTER TABLE IF EXISTS public.lnk_user_company DROP CONSTRAINT IF EXISTS lnk_user_company_user_id_fkey;
            ALTER TABLE public.lnk_user_company SET SCHEMA extra_meta;
          END IF;

          -- lnk_dashboard_orders
          IF EXISTS (
            SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'lnk_dashboard_orders'
          ) AND NOT EXISTS (
            SELECT 1 FROM pg_tables WHERE schemaname = 'extra_meta' AND tablename = 'lnk_dashboard_orders'
          ) THEN
            ALTER TABLE IF EXISTS public.lnk_dashboard_orders DROP CONSTRAINT IF EXISTS lnk_dashboard_orders_id_dashboard_fkey;
            ALTER TABLE public.lnk_dashboard_orders SET SCHEMA extra_meta;
          END IF;

          -- ext_int_users
          IF EXISTS (
            SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'ext_int_users'
          ) AND NOT EXISTS (
            SELECT 1 FROM pg_tables WHERE schemaname = 'extra_meta' AND tablename = 'ext_int_users'
          ) THEN
            ALTER TABLE public.ext_int_users DROP CONSTRAINT IF EXISTS ext_int_users_user_id_fkey;
            ALTER TABLE public.ext_int_users SET SCHEMA extra_meta;
          END IF;

          -- bi_fact_list
          IF EXISTS (
            SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'bi_fact_list'
          ) AND NOT EXISTS (
            SELECT 1 FROM pg_tables WHERE schemaname = 'extra_meta' AND tablename = 'bi_fact_list'
          ) THEN
            ALTER TABLE public.bi_fact_list SET SCHEMA extra_meta;
          END IF;

          -- recreate constraints with new schema references
          -- orders -> companies
          IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='extra_meta' AND table_name='orders') THEN
            ALTER TABLE extra_meta.orders DROP CONSTRAINT IF EXISTS orders_company_id_fkey;
            ALTER TABLE extra_meta.orders ADD CONSTRAINT orders_company_id_fkey FOREIGN KEY (id_company) REFERENCES extra_meta.companies(id) ON DELETE CASCADE;
          END IF;

          -- lnk_role_company -> companies, ab_role
          IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='extra_meta' AND table_name='lnk_role_company') THEN
            ALTER TABLE extra_meta.lnk_role_company DROP CONSTRAINT IF EXISTS lnk_role_company_company_id_fkey;
            ALTER TABLE extra_meta.lnk_role_company ADD CONSTRAINT lnk_role_company_company_id_fkey FOREIGN KEY (id_company) REFERENCES extra_meta.companies(id) ON DELETE CASCADE;
            ALTER TABLE extra_meta.lnk_role_company DROP CONSTRAINT IF EXISTS lnk_role_company_role_id_fkey;
            ALTER TABLE extra_meta.lnk_role_company ADD CONSTRAINT lnk_role_company_role_id_fkey FOREIGN KEY (id_role) REFERENCES public.ab_role(id) ON DELETE CASCADE;
          END IF;

          -- lnk_user_company -> companies, ab_user
          IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='extra_meta' AND table_name='lnk_user_company') THEN
            ALTER TABLE extra_meta.lnk_user_company DROP CONSTRAINT IF EXISTS lnk_user_company_company_id_fkey;
            ALTER TABLE extra_meta.lnk_user_company ADD CONSTRAINT lnk_user_company_company_id_fkey FOREIGN KEY (id_company) REFERENCES extra_meta.companies(id) ON DELETE CASCADE;
            ALTER TABLE extra_meta.lnk_user_company DROP CONSTRAINT IF EXISTS lnk_user_company_user_id_fkey;
            ALTER TABLE extra_meta.lnk_user_company ADD CONSTRAINT lnk_user_company_user_id_fkey FOREIGN KEY (id_user) REFERENCES public.ab_user(id) ON DELETE CASCADE;
          END IF;

          -- lnk_dashboard_orders -> dashboards, orders
          IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='extra_meta' AND table_name='lnk_dashboard_orders') THEN
            ALTER TABLE extra_meta.lnk_dashboard_orders DROP CONSTRAINT IF EXISTS lnk_dashboard_orders_id_dashboard_fkey;
            ALTER TABLE extra_meta.lnk_dashboard_orders ADD CONSTRAINT lnk_dashboard_orders_id_dashboard_fkey FOREIGN KEY (id_dashboard) REFERENCES public.dashboards(id) ON DELETE CASCADE;
            ALTER TABLE extra_meta.lnk_dashboard_orders DROP CONSTRAINT IF EXISTS lnk_dashboard_orders_id_order_fkey;
            ALTER TABLE extra_meta.lnk_dashboard_orders ADD CONSTRAINT lnk_dashboard_orders_id_order_fkey FOREIGN KEY (id_order) REFERENCES extra_meta.orders(id) ON DELETE CASCADE;
          END IF;

          -- ext_int_users -> ab_user
          IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='extra_meta' AND table_name='ext_int_users') THEN
            ALTER TABLE extra_meta.ext_int_users DROP CONSTRAINT IF EXISTS ext_int_users_user_id_fkey;
            ALTER TABLE extra_meta.ext_int_users ADD CONSTRAINT ext_int_users_user_id_fkey FOREIGN KEY (id) REFERENCES public.ab_user(id) ON DELETE CASCADE;
          END IF;
        END
        $$;
        """
    )


def downgrade():
    op.execute(
        """
        DO $$
        BEGIN
          -- drop constraints to allow set schema back
          IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='extra_meta' AND table_name='orders') THEN
            ALTER TABLE extra_meta.orders DROP CONSTRAINT IF EXISTS orders_company_id_fkey;
          END IF;
          IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='extra_meta' AND table_name='lnk_role_company') THEN
            ALTER TABLE extra_meta.lnk_role_company DROP CONSTRAINT IF EXISTS lnk_role_company_company_id_fkey;
            ALTER TABLE extra_meta.lnk_role_company DROP CONSTRAINT IF EXISTS lnk_role_company_role_id_fkey;
          END IF;
          IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='extra_meta' AND table_name='lnk_user_company') THEN
            ALTER TABLE extra_meta.lnk_user_company DROP CONSTRAINT IF EXISTS lnk_user_company_company_id_fkey;
            ALTER TABLE extra_meta.lnk_user_company DROP CONSTRAINT IF EXISTS lnk_user_company_user_id_fkey;
          END IF;
          IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='extra_meta' AND table_name='lnk_dashboard_orders') THEN
            ALTER TABLE extra_meta.lnk_dashboard_orders DROP CONSTRAINT IF EXISTS lnk_dashboard_orders_id_dashboard_fkey;
            ALTER TABLE extra_meta.lnk_dashboard_orders DROP CONSTRAINT IF EXISTS lnk_dashboard_orders_id_order_fkey;
          END IF;
          IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='extra_meta' AND table_name='ext_int_users') THEN
            ALTER TABLE extra_meta.ext_int_users DROP CONSTRAINT IF EXISTS ext_int_users_user_id_fkey;
          END IF;

          -- move tables back
          IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'extra_meta' AND tablename = 'bi_fact_list') THEN
            ALTER TABLE extra_meta.bi_fact_list SET SCHEMA public;
          END IF;
          IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'extra_meta' AND tablename = 'lnk_dashboard_orders') THEN
            ALTER TABLE extra_meta.lnk_dashboard_orders SET SCHEMA public;
          END IF;
          IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'extra_meta' AND tablename = 'lnk_user_company') THEN
            ALTER TABLE extra_meta.lnk_user_company SET SCHEMA public;
          END IF;
          IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'extra_meta' AND tablename = 'lnk_role_company') THEN
            ALTER TABLE extra_meta.lnk_role_company SET SCHEMA public;
          END IF;
          IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'extra_meta' AND tablename = 'orders') THEN
            ALTER TABLE extra_meta.orders SET SCHEMA public;
          END IF;
          IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'extra_meta' AND tablename = 'ext_int_users') THEN
            ALTER TABLE extra_meta.ext_int_users SET SCHEMA public;
          END IF;
          IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'extra_meta' AND tablename = 'companies') THEN
            ALTER TABLE extra_meta.companies SET SCHEMA public;
          END IF;

          -- recreate original constraints in public
          IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='orders') THEN
            ALTER TABLE public.orders ADD CONSTRAINT orders_company_id_fkey FOREIGN KEY (id_company) REFERENCES public.companies(id) ON DELETE CASCADE;
          END IF;
          IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='lnk_role_company') THEN
            ALTER TABLE public.lnk_role_company ADD CONSTRAINT lnk_role_company_company_id_fkey FOREIGN KEY (id_company) REFERENCES public.companies(id) ON DELETE CASCADE;
            ALTER TABLE public.lnk_role_company ADD CONSTRAINT lnk_role_company_role_id_fkey FOREIGN KEY (id_role) REFERENCES public.ab_role(id) ON DELETE CASCADE;
          END IF;
          IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='lnk_user_company') THEN
            ALTER TABLE public.lnk_user_company ADD CONSTRAINT lnk_user_company_company_id_fkey FOREIGN KEY (id_company) REFERENCES public.companies(id) ON DELETE CASCADE;
            ALTER TABLE public.lnk_user_company ADD CONSTRAINT lnk_user_company_user_id_fkey FOREIGN KEY (id_user) REFERENCES public.ab_user(id) ON DELETE CASCADE;
          END IF;
          IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='lnk_dashboard_orders') THEN
            ALTER TABLE public.lnk_dashboard_orders ADD CONSTRAINT lnk_dashboard_orders_id_dashboard_fkey FOREIGN KEY (id_dashboard) REFERENCES public.dashboards(id) ON DELETE CASCADE;
            ALTER TABLE public.lnk_dashboard_orders ADD CONSTRAINT lnk_dashboard_orders_id_order_fkey FOREIGN KEY (id_order) REFERENCES public.orders(id) ON DELETE CASCADE;
          END IF;
        END
        $$;
        DROP SCHEMA IF EXISTS extra_meta CASCADE;
        """
    )



