"""articles.rank_at: sort key of the smart feed (story freshness + importance)

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-04
"""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("articles", sa.Column("rank_at", sa.DateTime(timezone=True), nullable=True))
    op.execute("UPDATE articles SET rank_at = published_at")
    op.create_index("ix_articles_rank", "articles", [sa.text("rank_at DESC"), sa.text("id DESC")])


def downgrade() -> None:
    op.drop_index("ix_articles_rank", table_name="articles")
    op.drop_column("articles", "rank_at")
