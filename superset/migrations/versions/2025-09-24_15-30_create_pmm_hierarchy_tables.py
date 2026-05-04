"""Create PMM hierarchical structure tables

This migration creates tables to support PMM hierarchical structure:
- pmm_books: Top level containers with display order
- pmm_chapters: Middle level containers within books
- pmm_dashboard_items: Dashboard placement in hierarchy with order

Revision ID: create_pmm_hierarchy
Revises: 0a3b763e558f
Create Date: 2025-09-24 15:30:00.000000

"""

# revision identifiers, used by Alembic.
revision = 'create_pmm_hierarchy'
down_revision = '0a3b763e558f'

from alembic import op
import sqlalchemy as sa


def upgrade():
    
    op.create_table(
        'books',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(255), nullable=False),
        sa.Column('display_order', sa.Integer(), nullable=False, server_default='0'),
        sa.PrimaryKeyConstraint('id'),
        schema='extra_meta'
    )
    
    op.create_index(
        'ix_books_display_order', 
        'books', 
        ['display_order'], 
        schema='extra_meta'
    )
    
    op.create_table(
        'chapters',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(255), nullable=False),
        sa.Column('display_order', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('id_book', sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(
            ['id_book'], 
            ['extra_meta.books.id'], 
            name='fk_chapters_book',
            ondelete='CASCADE'
        ),
        schema='extra_meta'
    )
    
    op.create_index(
        'ix_chapters_book_order', 
        'chapters', 
        ['id_book', 'display_order'], 
        schema='extra_meta'
    )
    
    op.create_table(
        'lnk_chapter_dashboard',
        sa.Column('id_chapter', sa.Integer(), nullable=False),
        sa.Column('id_dashboard', sa.Integer(), nullable=False),
        sa.Column('display_order', sa.Integer(), nullable=False, server_default='0'),
        sa.PrimaryKeyConstraint('id_chapter', 'id_dashboard'),
        sa.ForeignKeyConstraint(
            ['id_chapter'], 
            ['extra_meta.chapters.id'], 
            name='fk_lnk_chapter_dashboard_chapter',
            ondelete='CASCADE'
        ),
        sa.ForeignKeyConstraint(
            ['id_dashboard'], 
            ['public.dashboards.id'], 
            name='fk_lnk_chapter_dashboard_dashboard',
            ondelete='CASCADE'
        ),
        schema='extra_meta'
    )
    
    op.create_index(
        'ix_lnk_chapter_dashboard_chapter_order', 
        'lnk_chapter_dashboard', 
        ['id_chapter', 'display_order'], 
        schema='extra_meta'
    )
    
    op.create_index(
        'ix_lnk_chapter_dashboard_dashboard', 
        'lnk_chapter_dashboard', 
        ['id_dashboard'], 
        schema='extra_meta'
    )
    
    print("PMM hierarchical structure tables created successfully")


def downgrade():

    op.drop_table('lnk_chapter_dashboard', schema='extra_meta')
    op.drop_table('chapters', schema='extra_meta')
    op.drop_table('books', schema='extra_meta')
    
    print("PMM hierarchical structure tables dropped successfully")
