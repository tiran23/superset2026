"""Add company_name_sso column to ext_int_users table

Revision ID: add_company_name_sso_column
Revises: add_show_estimation_mark_column
Create Date: 2026-08-10 00:00:00.000000
"""

# revision identifiers, used by Alembic.
revision = "add_company_name_sso_column"
down_revision = "add_show_estimation_mark_column"

from alembic import op
import sqlalchemy as sa


def upgrade() -> None:
    """Add company_name_sso column to extra_meta.ext_int_users table.

    Значение приходит синхронизацией из МУП, как и is_external.
    Nullable: у пользователя может не быть компании в SSO.
    """
    op.execute(
        "ALTER TABLE extra_meta.ext_int_users "
        "ADD COLUMN IF NOT EXISTS company_name_sso text"
    )


def downgrade() -> None:
    """Remove company_name_sso column from extra_meta.ext_int_users table."""
    op.execute(
        "ALTER TABLE extra_meta.ext_int_users "
        "DROP COLUMN IF EXISTS company_name_sso"
    )
