"""Alembic environment. Migrations are hand-written SQL and run as the owner role."""

import os
from pathlib import Path

from alembic import context
from sqlalchemy import create_engine

# Load .env so `alembic upgrade head` works without exporting anything.
env_file = Path(__file__).resolve().parent.parent / ".env"
if env_file.exists():
    for line in env_file.read_text().splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, _, value = line.partition("=")
            os.environ.setdefault(key.strip(), value.strip())

url = os.environ["MIGRATION_DATABASE_URL"]


def run() -> None:
    engine = create_engine(url)
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=None)
        with context.begin_transaction():
            context.run_migrations()


run()
