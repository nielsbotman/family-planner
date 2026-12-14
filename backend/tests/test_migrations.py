"""Migrations must produce exactly the schema the models describe, also for pre-migration databases."""
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import create_engine, inspect

from app.db import Base
from app.migrations import upgrade_database
from app.models import CalendarAccount, CalendarSource, Event


def _no_schema_drift(engine) -> bool:
    with engine.connect() as connection:
        return compare_metadata(MigrationContext.configure(connection), Base.metadata) == []


def test_fresh_database(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'fresh.db'}")
    upgrade_database(engine)
    assert _no_schema_drift(engine)


def test_database_from_before_migrations_is_upgraded(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    phase_one_tables = [t for t in Base.metadata.sorted_tables
                        if t.name not in {CalendarAccount.__tablename__, CalendarSource.__tablename__, Event.__tablename__}]
    Base.metadata.create_all(engine, tables=phase_one_tables)  # what create_all made in phases 1-2

    upgrade_database(engine)
    assert "events" in inspect(engine).get_table_names()
    assert _no_schema_drift(engine)
