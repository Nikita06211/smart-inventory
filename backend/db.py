import os
from pathlib import Path

import psycopg
from psycopg.rows import dict_row


def connect():
    return psycopg.connect(
        os.environ.get("DATABASE_URL", "postgresql://inventory:inventory@127.0.0.1:5432/inventory"),
        row_factory=dict_row,
    )


if __name__ == "__main__":
    with connect() as conn:
        conn.execute(Path(__file__).with_name("schema.sql").read_text(encoding="utf-8"))
    print("Inventory schema is ready.")
