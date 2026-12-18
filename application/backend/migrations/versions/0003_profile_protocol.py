"""Add nullable student contact and request metadata."""
from alembic import op
import sqlalchemy as sa

revision = "0003_profile_protocol"
down_revision = "0002_persistent_risk_state"
branch_labels = None
depends_on = None

fields = [("users", "email", 254), ("security_events", "protocol", 20)]


def upgrade():
    inspector = sa.inspect(op.get_bind())
    for table, name, size in fields:
        if name not in {row["name"] for row in inspector.get_columns(table)}:
            op.add_column(table, sa.Column(name, sa.String(size), nullable=True))


def downgrade():
    for table, name, _ in reversed(fields):
        op.drop_column(table, name)
