# Family Planner — notes for Claude

## What this is
A wall-mounted tablet app for Niels' family: shared calendar, routines with picture steps, chores, rewards, meals and shopping. Users: two parents and young children (currently 3.5 years and a baby). The children cannot read yet.

The full plan (hosting choice, integrations, phasing) lives in `docs/PLAN.md`. Phases 1–2 (foundation, routines, rewards) are built. Phase 3 (iCloud calendar) is work in progress: backend done and tested, screens built but not yet reviewed. Niels paused it to first make a clickable UI prototype of the whole app; chores, meals + Bring come after that.

## Stack
- `backend/`: Python 3.12, FastAPI, SQLAlchemy 2, SQLite. Tests with pytest.
- `frontend/`: React + Vite + TypeScript, Tailwind v4, TanStack Query, react-i18next (nl + en).
- One Docker image: the backend serves the built frontend. `docker compose up`.

## Rules Claude follows in this repo
- Readability over cleverness. Niels reads and reviews the code.
- Points are an append-only ledger (`PointsEntry`). Claude never updates or deletes ledger rows; corrections are new entries.
- Every point rule lives in `backend/app/services/points.py` and has a pytest test.
- Every mutating endpoint calls `manager.broadcast(topic)` so the tablet and parents' phones update live. A new topic needs a matching entry in `frontend/src/lib/realtime.ts`.
- Kid-facing screens must work without reading: picture + audio for everything, touch targets of at least ~120 px, no punishment (no point loss for missed steps).
- Every user-facing string goes in both `frontend/src/i18n/nl.json` and `en.json`. Bilingual data fields use `_nl` / `_en` suffixes and are read via `useLocalized().pick`.
- Kid actions (tick a step, ask for a reward) are open on the wall. Setup changes and approving rewards need a parent session (`require_parent`).
- Schema changes go through Alembic (`backend/alembic/`). The app runs `upgrade head` on startup (`app/migrations.py`). After changing `app/models.py`, Claude generates a migration with `alembic revision --autogenerate` and checks `tests/test_migrations.py` still passes.
- Calendar providers implement `CalendarProvider` (`app/services/calendar/base.py`). Blocking network calls run via `run_in_threadpool`. The wall reads only the local `Event` cache.

## Commands
```bash
cd backend && pip install -r requirements-dev.txt && pytest
cd backend && uvicorn app.main:app --reload            # API on :8000
cd frontend && npm install && npm run dev               # UI on :5173, proxies /api and /ws to :8000
docker compose up --build                               # everything on :8000
```
