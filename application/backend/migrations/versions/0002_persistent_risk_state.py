"""Persist shared rolling risk windows and challenge grants.

Revision ID: 0002_persistent_risk_state
Revises: 0001_existing_schema
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_persistent_risk_state"
down_revision = "0001_existing_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("risk_activities"):
        op.create_table(
            "risk_activities",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("subject_key", sa.String(length=160), nullable=False),
            sa.Column("activity_type", sa.String(length=24), nullable=False),
            sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("value", sa.String(length=100), nullable=True),
        )
        op.create_index(
            "ix_risk_activity_window",
            "risk_activities",
            ["activity_type", "subject_key", "occurred_at"],
        )
    if not inspector.has_table("risk_challenges"):
        op.create_table(
            "risk_challenges",
            sa.Column("subject_key", sa.String(length=160), primary_key=True),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_risk_challenges_expires_at", "risk_challenges", ["expires_at"])


def downgrade() -> None:
    op.drop_index("ix_risk_challenges_expires_at", table_name="risk_challenges")
    op.drop_table("risk_challenges")
    op.drop_index("ix_risk_activity_window", table_name="risk_activities")
    op.drop_table("risk_activities")
