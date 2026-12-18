"""Append courses from a UTF-8 CSV supplied on stdin, atomically."""
import csv
import sys

from sqlalchemy import select

from app.database.connection import SessionLocal
from app.models import Course


def main():
    sys.stdin.reconfigure(encoding="utf-8-sig")
    reader = csv.DictReader(sys.stdin)
    if reader.fieldnames != ["code", "name", "credits", "capacity", "schedule"]:
        raise SystemExit("Expected code,name,credits,capacity,schedule")
    with SessionLocal.begin() as db:
        codes = set(db.scalars(select(Course.code)))
        count = 0
        for i, row in enumerate(reader, 2):
            if None in row or any(not v or not v.strip() for v in row.values()):
                raise SystemExit(f"Invalid CSV row {i}")
            data = {k: v.strip() for k, v in row.items()}
            if data["code"] in codes:
                raise SystemExit(f"Duplicate course at row {i}")
            for field in ("credits", "capacity"):
                value = data[field]
                if not value.isdecimal() or not 1 <= int(value) <= 2147483647:
                    raise SystemExit(f"Invalid {field} at row {i}")
                data[field] = int(value)
            codes.add(data["code"])
            db.add(Course(**data, registered=0))
            count += 1
    print(f"Imported {count} courses")


if __name__ == "__main__":
    main()
