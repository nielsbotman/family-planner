from alembic import context

from app import models  # noqa: F401  (registers all tables on Base.metadata)
from app.db import Base, engine

target_metadata = Base.metadata


def run_migrations() -> None:
    # app/migrations.py passes its own connection; the alembic CLI uses the app's engine.
    connection = context.config.attributes.get("connection")
    if connection is not None:
        _run(connection)
        return
    with engine.begin() as conn:
        _run(conn)


def _run(connection) -> None:
    # render_as_batch: SQLite can't ALTER most things; batch mode rebuilds tables instead.
    context.configure(connection=connection, target_metadata=target_metadata, render_as_batch=True)
    with context.begin_transaction():
        context.run_migrations()


run_migrations()
