"""Add rating fields to bi_fact_list table

Revision ID: add_rating_fields
Revises: adding_fact_folders_models
Create Date: 2026-08-27 12:00:00.000000
"""

# revision identifiers, used by Alembic.
revision = "add_rating_fields"
down_revision = "adding_fact_folders_models"

from alembic import op


def upgrade() -> None:
    """Add name_rating and display_order_rating to extra_meta.bi_fact_list.

    Заполняются пользователем через swagger. Пустой name_rating означает,
    что факт не показывается в окне рейтинга.
    """
    op.execute(
        "ALTER TABLE extra_meta.bi_fact_list "
        "ADD COLUMN IF NOT EXISTS name_rating text"
    )
    op.execute(
        "ALTER TABLE extra_meta.bi_fact_list "
        "ADD COLUMN IF NOT EXISTS display_order_rating integer"
    )


def downgrade() -> None:
    """Remove rating fields from extra_meta.bi_fact_list table."""
    op.execute(
        "ALTER TABLE extra_meta.bi_fact_list "
        "DROP COLUMN IF EXISTS display_order_rating"
    )
    op.execute(
        "ALTER TABLE extra_meta.bi_fact_list "
        "DROP COLUMN IF EXISTS name_rating"
    )
