"""Create the first operator without demo data."""
from getpass import getpass

from sqlalchemy import select

from app.core.security import hash_password
from app.database.connection import SessionLocal
from app.models import User


def main():
    password = getpass("New admin password (16+ characters): ")
    if len(password) < 16 or password != getpass("Confirm password: "):
        raise SystemExit("Invalid length or passwords differ")
    with SessionLocal.begin() as db:
        if db.scalar(select(User.id).where(User.role == "admin")) is not None:
            raise SystemExit("An admin already exists")
        db.add(User(username="admin", full_name="Administrator", role="admin",
                    password_hash=hash_password(password)))
    print("Created admin")


if __name__ == "__main__":
    main()
