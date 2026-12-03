"""stories (articles.story_id, articles.title_terms) and bot digest subscribers

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-03
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("articles", sa.Column("story_id", sa.BigInteger, nullable=True))
    op.add_column("articles", sa.Column("title_terms", sa.Text, nullable=True))
    op.create_index("ix_articles_story", "articles", ["story_id"])
    op.create_index(
        "ix_articles_unclustered", "articles", ["fetched_at"], postgresql_where=sa.text("story_id IS NULL")
    )
    op.create_table(
        "subscribers",
        sa.Column("user_id", sa.BigInteger, primary_key=True),
        sa.Column("chat_id", sa.BigInteger, nullable=False),
        sa.Column("language", sa.String(8), nullable=False, server_default="ru"),
        sa.Column("digest_enabled", sa.Boolean, nullable=False, server_default=sa.text("false")),
        sa.Column("digest_hours", JSONB, nullable=False, server_default=sa.text("'[9, 19]'::jsonb")),
        sa.Column(
            "digest_categories",
            JSONB,
            nullable=False,
            server_default=sa.text("""'["world", "technology", "gaming"]'::jsonb"""),
        ),
        sa.Column("tz_offset_minutes", sa.Integer, nullable=False, server_default="180"),
        sa.Column("last_digest_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("blocked", sa.Boolean, nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("subscribers")
    op.drop_index("ix_articles_unclustered", table_name="articles")
    op.drop_index("ix_articles_story", table_name="articles")
    op.drop_column("articles", "title_terms")
    op.drop_column("articles", "story_id")
