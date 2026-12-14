"""End-to-end through the HTTP API: what the wall tablet and a parent's phone do."""


def test_setup_creates_first_parent_and_only_once(client):
    payload = {"name": "Niels", "role": "parent", "color": "#3B82F6", "pin": "1234"}
    assert client.get("/api/auth/me").json()["needs_setup"] is True
    assert client.post("/api/auth/setup", json=payload).status_code == 200
    assert client.get("/api/auth/me").json()["parent"]["name"] == "Niels"
    assert client.post("/api/auth/setup", json=payload).status_code == 409


def test_login_with_wrong_pin_fails(parent_client):
    parent_id = parent_client.get("/api/auth/me").json()["parent"]["id"]
    parent_client.post("/api/auth/logout")
    assert parent_client.post("/api/auth/login", json={"profile_id": parent_id, "pin": "0000"}).status_code == 401
    assert parent_client.post("/api/auth/login", json={"profile_id": parent_id, "pin": "1234"}).status_code == 200


def test_setup_endpoints_need_a_parent(client):
    response = client.post("/api/rewards", json={"name_nl": "x", "name_en": "x", "cost": 1})
    assert response.status_code == 401


def test_child_completes_routine_from_the_wall(client, child, routine):
    today = client.get("/api/routines/today", params={"profile_id": child.id}).json()
    assert len(today) == 1 and today[0]["done"] is False

    first, second = today[0]["steps"]
    result = client.post(f"/api/routines/steps/{first['id']}/complete").json()
    assert result == {"step_id": first["id"], "done": True, "points": 2, "routine_done": False}

    result = client.post(f"/api/routines/steps/{second['id']}/complete").json()
    assert result["routine_done"] is True and result["points"] == 3

    undone = client.post(f"/api/routines/steps/{second['id']}/undo").json()
    assert undone["done"] is False and undone["points"] == 2


def test_reward_flow_child_asks_parent_approves(parent_client, child, routine, reward):
    for step in routine.steps:
        parent_client.post(f"/api/routines/steps/{step.id}/complete")

    request = parent_client.post("/api/rewards/requests", json={"profile_id": child.id, "reward_id": reward.id})
    assert request.status_code == 201
    # Asking twice does not create a second request.
    again = parent_client.post("/api/rewards/requests", json={"profile_id": child.id, "reward_id": reward.id})
    assert again.json()["id"] == request.json()["id"]

    approved = parent_client.post(f"/api/rewards/requests/{request.json()['id']}/approve")
    assert approved.json()["status"] == "approved"
    profiles = {p["id"]: p for p in parent_client.get("/api/profiles").json()}
    assert profiles[child.id]["points"] == 0


def test_child_cannot_ask_without_enough_points(client, child, reward):
    response = client.post("/api/rewards/requests", json={"profile_id": child.id, "reward_id": reward.id})
    assert response.status_code == 409


def test_parent_creates_routine_with_steps(parent_client, child):
    response = parent_client.post("/api/routines", json={
        "profile_id": child.id, "name_nl": "Middag", "name_en": "Afternoon", "time_of_day": "afternoon",
        "weekdays": [3, 6],
        "steps": [{"label_nl": "Fruit eten", "label_en": "Eat fruit", "emoji": "🍎"}],
    })
    assert response.status_code == 201
    body = response.json()
    assert body["weekdays"] == [3, 6]
    assert body["steps"][0]["emoji"] == "🍎"


def test_only_parents_get_a_pin(parent_client):
    response = parent_client.post("/api/profiles", json={"name": "Kid", "role": "child", "color": "#22C55E", "pin": "1111"})
    assert response.status_code == 422
