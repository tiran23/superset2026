"""Add dashboard description table

Revision ID: dashboard_description_20251001
Revises: bi_fact_ext_code_constraints
Create Date: 2025-10-01 12:00:00.000000
"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "dashboard_description_20251001"
down_revision = "bi_fact_ext_code_constraints"
branch_labels = None
depends_on = None


SCHEMA = "extra_meta"
TABLE_NAME = "dashboard_description"


def upgrade():
    op.create_table(
        TABLE_NAME,
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("id_dashboard", sa.Integer(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("image", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(
            ["id_dashboard"],
            ["public.dashboards.id"],
            name="fk_dashboard_description_dashboard",
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "id_dashboard",
            name="uq_dashboard_description_dashboard",
        ),
        schema=SCHEMA,
    )

    op.create_index(
        "ix_dashboard_description_dashboard",
        TABLE_NAME,
        ["id_dashboard"],
        unique=False,
        schema=SCHEMA,
    )


def downgrade():
    op.drop_index(
        "ix_dashboard_description_dashboard",
        table_name=TABLE_NAME,
        schema=SCHEMA,
    )
    op.drop_table(TABLE_NAME, schema=SCHEMA)

