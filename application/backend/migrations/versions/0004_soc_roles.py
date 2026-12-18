"""Allow SOC moderators alongside administrators and students."""
from alembic import op
import sqlalchemy as sa

revision = "0004_soc_roles"
down_revision = "0003_profile_protocol"
branch_labels = None
depends_on = None


def replace_roles(condition):
    with op.batch_alter_table("users") as batch:
        batch.drop_constraint("check_user_role", type_="check")
        batch.create_check_constraint("check_user_role", condition)


def upgrade():
    replace_roles("role IN ('admin', 'mod', 'student')")


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT count(*) FROM users WHERE role = 'mod'")):
        raise RuntimeError("Reassign moderator accounts before downgrading")
    replace_roles("role IN ('admin', 'student')")
