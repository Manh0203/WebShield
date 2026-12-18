"""Bootstrap the ORM schema for fresh and pre-Alembic installations.

Revision ID: 0001_existing_schema
Revises:
"""
from alembic import op

revision = "0001_existing_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # The app was previously deployed with create_all(). Reuse each ORM table's
    # definition, creating only missing tables so existing volumes can adopt
    # Alembic without resetting or copying their data.
    import app.models  # noqa: F401
    from app.database.connection import Base

    bind = op.get_bind()
    legacy_tables = [
        table for name, table in Base.metadata.tables.items()
        if name not in {"risk_activities", "risk_challenges"}
    ]
    Base.metadata.create_all(bind=bind, tables=legacy_tables, checkfirst=True)


def downgrade() -> None:
    # This revision adopts an existing production schema; dropping it would
    # destroy user data. New changes should use reversible follow-up revisions.
    pass
