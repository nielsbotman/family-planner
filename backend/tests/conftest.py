import os
import tempfile

# Point the app at a throwaway data dir before anything imports app.config.
os.environ.setdefault("PLANNER_DATA_DIR", tempfile.mkdtemp(prefix="planner-test-"))
os.environ.setdefault("PLANNER_SECRET_KEY", "test-secret")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db import Base, get_db
from app.main import app
from app.models import Profile, Reward, Role, Routine, RoutineStep, TimeOfDay


@pytest.fixture
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, expire_on_commit=False)()
    yield session
    session.close()


@pytest.fixture
def client(db):
    app.dependency_overrides[get_db] = lambda: db
    # Skip the lifespan (it seeds the real data dir); tests build their own data.
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def child(db):
    profile = Profile(name="Kid", role=Role.child, color="#F59E0B")
    db.add(profile)
    db.commit()
    return profile


@pytest.fixture
def routine(db, child):
    routine = Routine(
        profile_id=child.id, name_nl="Ochtend", name_en="Morning", time_of_day=TimeOfDay.morning,
        steps=[
            RoutineStep(position=0, label_nl="Aankleden", label_en="Get dressed", points=2),
            RoutineStep(position=1, label_nl="Tanden", label_en="Teeth", points=1),
        ],
    )
    db.add(routine)
    db.commit()
    return routine


@pytest.fixture
def reward(db):
    reward = Reward(name_nl="Sticker", name_en="Sticker", cost=3)
    db.add(reward)
    db.commit()
    return reward


@pytest.fixture
def parent_client(client):
    """A client logged in as a parent (created through first-run setup)."""
    response = client.post(
        "/api/auth/setup",
        json={"name": "Niels", "role": "parent", "color": "#3B82F6", "pin": "1234"},
    )
    assert response.status_code == 200
    return client


@pytest.fixture
def caldav_server(tmp_path):
    """A fresh Radicale CalDAV server with two calendars, like an iCloud account."""
    from tests.radicale_server import start_radicale

    process, server = start_radicale(tmp_path)
    principal = server.client().principal()
    principal.make_calendar(name="Gezin")
    principal.make_calendar(name="Niels werk")
    yield server
    process.terminate()
    process.wait()
