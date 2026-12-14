"""The wall tablet falls back to kid mode by itself; a parent's phone stays logged in."""
import app.auth


def _login(client, remember: bool):
    parent_id = client.get("/api/auth/me").json()["parent"]["id"]
    client.post("/api/auth/logout")
    client.post("/api/auth/login", json={"profile_id": parent_id, "pin": "1234", "remember": remember})


def test_wall_session_expires(parent_client, monkeypatch):
    _login(parent_client, remember=False)
    assert parent_client.get("/api/auth/me").json()["parent"] is not None
    monkeypatch.setattr(app.auth, "SHORT_SESSION_SECONDS", -1)  # as if 10 minutes passed
    assert parent_client.get("/api/auth/me").json()["parent"] is None


def test_remembered_session_survives(parent_client, monkeypatch):
    _login(parent_client, remember=True)
    monkeypatch.setattr(app.auth, "SHORT_SESSION_SECONDS", -1)
    assert parent_client.get("/api/auth/me").json()["parent"] is not None
