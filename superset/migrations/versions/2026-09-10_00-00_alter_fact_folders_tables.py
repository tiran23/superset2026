"""Allow null display_order and add unique constraints

Revision ID: fact_folders_nullable_order
Revises: add_rating_fields
Create Date: 2026-09-10 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

revision = "fact_folders_nullable_order"
down_revision = "add_rating_fields"
branch_labels = None
depends_on = None

SCHEMA = "extra_meta"


def upgrade():
    # разрешаем NULL
    op.alter_column(
        "fact_folders", "display_order",
        existing_type=sa.Integer(),
        nullable=True,
        schema=SCHEMA,
    )
    op.alter_column(
        "lnk_fact_fact_folder", "display_order",
        existing_type=sa.Integer(),
        nullable=True,
        schema=SCHEMA,
    )

    # уникальность в рамках родителя, NULL не конфликтуют между собой
    # COALESCE нужен, потому что в Postgres NULL != NULL и корневые папки
    # иначе не попали бы в одну группу
    op.execute(f"""
        CREATE UNIQUE INDEX uq_fact_folders_display_order
        ON {SCHEMA}.fact_folders (COALESCE(parent_id, -1), display_order)
        WHERE display_order IS NOT NULL
    """)

    op.execute(f"""
        CREATE UNIQUE INDEX uq_fact_folder_link_display_order
        ON {SCHEMA}.lnk_fact_fact_folder (id_folder, display_order)
        WHERE display_order IS NOT NULL
    """)


def downgrade():
    op.execute(f"DROP INDEX IF EXISTS {SCHEMA}.uq_fact_folder_link_display_order")
    op.execute(f"DROP INDEX IF EXISTS {SCHEMA}.uq_fact_folders_display_order")

    op.alter_column(
        "lnk_fact_fact_folder", "display_order",
        existing_type=sa.Integer(),
        nullable=False,
        schema=SCHEMA,
    )
    op.alter_column(
        "fact_folders", "display_order",
        existing_type=sa.Integer(),
        nullable=False,
        schema=SCHEMA,
    )
