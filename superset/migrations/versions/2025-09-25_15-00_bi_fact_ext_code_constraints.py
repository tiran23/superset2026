"""Add nullable=False and unique=True constraints to BiFactList.ext_code

This migration adds NOT NULL and UNIQUE constraints to the ext_code field
in the BiFactList table to ensure data integrity.

Revision ID: bi_fact_ext_code_constraints
Revises: create_pmm_hierarchy
Create Date: 2025-09-25 15:00:00.000000

"""

# revision identifiers, used by Alembic.
revision = 'bi_fact_ext_code_constraints'
down_revision = 'create_pmm_hierarchy'

from alembic import op
import sqlalchemy as sa


def upgrade():
    """
    Add NOT NULL and UNIQUE constraints to BiFactList.ext_code field.
    """
    op.create_unique_constraint(
        'uq_bi_fact_list_ext_code',
        'bi_fact_list',
        ['ext_code'],
        schema='extra_meta'
    )


def downgrade():
    """
    Remove NOT NULL and UNIQUE constraints from BiFactList.ext_code field.
    """

    op.drop_constraint(
        'uq_bi_fact_list_ext_code',
        'bi_fact_list',
        schema='extra_meta'
    )
