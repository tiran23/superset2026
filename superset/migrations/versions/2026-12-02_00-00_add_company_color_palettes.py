"""Add company color palettes and active user palette tables

Revision ID: add_company_color_palettes
Revises: fact_folders_nullable_order
Create Date: 2026-12-02 00:00:00.000000

"""
import sqlalchemy as sa
from alembic import op

revision = "add_company_color_palettes"
down_revision = "fact_folders_nullable_order"
branch_labels = None
depends_on = None

SCHEMA = "extra_meta"


def upgrade():
    op.create_table(
        "company_color_palettes",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "company_id",
            sa.Integer(),
            sa.ForeignKey(f"{SCHEMA}.companies.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "owner_id",
            sa.Integer(),
            sa.ForeignKey("ab_user.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(120), nullable=True),
        sa.Column("colors", sa.JSON(), nullable=False),
        sa.Column(
            "is_shared",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint(
            "company_id",
            "owner_id",
            name="uq_company_color_palettes_company_owner",
        ),
        schema=SCHEMA,
    )
    op.create_index(
        "ix_company_color_palettes_company_shared",
        "company_color_palettes",
        ["company_id", "is_shared"],
        schema=SCHEMA,
    )
    op.create_table(
        "user_company_active_palette",
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("ab_user.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "company_id",
            sa.Integer(),
            sa.ForeignKey(f"{SCHEMA}.companies.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "palette_id",
            sa.Integer(),
            sa.ForeignKey(
                f"{SCHEMA}.company_color_palettes.id", ondelete="SET NULL"
            ),
            nullable=True,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(),
            nullable=False,
            server_default=sa.func.now(),
        ),
        schema=SCHEMA,
    )
    op.create_index(
        "ix_user_company_active_palette_palette_id",
        "user_company_active_palette",
        ["palette_id"],
        schema=SCHEMA,
    )


def downgrade():
    op.drop_index(
        "ix_user_company_active_palette_palette_id",
        table_name="user_company_active_palette",
        schema=SCHEMA,
    )
    op.drop_table("user_company_active_palette", schema=SCHEMA)
    op.drop_index(
        "ix_company_color_palettes_company_shared",
        table_name="company_color_palettes",
        schema=SCHEMA,
    )
    op.drop_table("company_color_palettes", schema=SCHEMA)
