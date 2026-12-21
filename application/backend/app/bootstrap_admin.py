"""Create the first operator without demo data."""
from getpass import getpass

from sqlalchemy import select

from app.core.security import hash_password
from app.database.connection import SessionLocal
from app.models import User


def prompt_password():
    print("Mat khau se an khi nhap. Nhan Enter sau moi lan nhap.", flush=True)
    while True:
        password = getpass("Mat khau admin moi (16-128 ky tu): ")
        if not 16 <= len(password) <= 128:
            print("Mat khau can tu 16 den 128 ky tu. Vui long nhap lai.", flush=True)
            continue
        if password != getpass("Nhap lai mat khau admin: "):
            print("Hai mat khau khong khop. Vui long nhap lai.", flush=True)
            continue
        return password


def main():
    password = prompt_password()
    with SessionLocal.begin() as db:
        if db.scalar(select(User.id).where(User.role == "admin")) is not None:
            raise SystemExit("An admin already exists")
        db.add(User(username="admin", full_name="Administrator", role="admin",
                    password_hash=hash_password(password)))
    print("Created admin")


if __name__ == "__main__":
    main()
