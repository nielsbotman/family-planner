"""Bring the database schema up to date on startup."""
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, inspect

from app.db import engine as app_engine

BASELINE_REVISION = "0001"  # the schema of phases 1-2, which used create_all before migrations existed
ALEMBIC_INI = Path(__file__).resolve().parent.parent / "alembic.ini"


def upgrade_database(engine: Engine = app_engine) -> None:
    config = Config(str(ALEMBIC_INI))
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        tables = set(inspect(connection).get_table_names())
        if "profiles" in tables and "alembic_version" not in tables:
            # A database made before migrations existed: mark it as the baseline, then upgrade.
            command.stamp(config, BASELINE_REVISION)
        command.upgrade(config, "head")
