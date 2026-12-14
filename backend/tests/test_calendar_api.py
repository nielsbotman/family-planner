"""The calendar API against a real CalDAV server (Radicale), the protocol iCloud uses."""
from datetime import date, timedelta

TOMORROW = date.today() + timedelta(days=1)
WEEK = {"start": date.today().isoformat(), "end": (date.today() + timedelta(days=7)).isoformat()}


def _connect(client, server, password=None):
    return client.post("/api/calendar/accounts", json={
        "username": server.username, "password": password or server.password, "server_url": server.url,
    })


def _family_setup(client, server):
    account = _connect(client, server).json()
    family = next(s for s in account["sources"] if s["name"] == "Gezin")
    client.put(f"/api/calendar/sources/{family['id']}", json={"profile_id": None, "visible": False, "is_family_target": True})
    return account, family


def test_wrong_password_is_rejected(parent_client, caldav_server):
    assert _connect(parent_client, caldav_server, password="wrong").status_code == 400
    assert parent_client.get("/api/calendar/accounts").json() == []


def test_connect_lists_calendars_and_never_returns_the_password(parent_client, caldav_server):
    response = _connect(parent_client, caldav_server)
    assert response.status_code == 201
    assert "secret" not in response.text
    assert sorted(s["name"] for s in response.json()["sources"]) == ["Gezin", "Niels werk"]
    assert all(s["visible"] is False for s in response.json()["sources"])


def test_calendar_setup_needs_a_parent(client, caldav_server):
    assert _connect(client, caldav_server).status_code == 401


def test_event_created_on_tablet_lands_in_the_family_calendar(parent_client, caldav_server, child, db):
    _family_setup(parent_client, caldav_server)
    response = parent_client.post("/api/calendar/events", json={
        "title": "Zwemles", "location": "Zwembad", "start": f"{TOMORROW}T10:00", "end": f"{TOMORROW}T11:00",
        "profile_ids": [child.id],
    })
    assert response.status_code == 204

    # On the server, as the co-parent's phone would see it:
    gezin = next(c for c in caldav_server.client().principal().calendars() if c.get_display_name() == "Gezin")
    ics = gezin.events()[0].data
    assert "SUMMARY:Zwemles" in ics and "CATEGORIES:Kid" in ics

    # And on the wall:
    events = parent_client.get("/api/calendar/events", params=WEEK).json()
    assert len(events) == 1
    event = events[0]
    assert event["title"] == "Zwemles" and event["profile_ids"] == [child.id] and event["editable"] is True


def test_edit_and_delete_an_event(parent_client, caldav_server):
    _family_setup(parent_client, caldav_server)
    created = parent_client.post("/api/calendar/events", json={"title": "Opa", "all_day": True, "start": str(TOMORROW), "end": str(TOMORROW)})
    assert created.status_code == 204
    event = parent_client.get("/api/calendar/events", params=WEEK).json()[0]
    assert event["all_day"] is True and event["start"] == event["end"] == str(TOMORROW)

    edited = parent_client.put(f"/api/calendar/events/{event['id']}", json={
        "title": "Opa en oma", "all_day": True, "start": str(TOMORROW), "end": str(TOMORROW + timedelta(days=1))})
    assert edited.status_code == 204
    updated = parent_client.get("/api/calendar/events", params=WEEK).json()[0]
    assert updated["title"] == "Opa en oma" and updated["end"] == str(TOMORROW + timedelta(days=1))

    assert parent_client.delete(f"/api/calendar/events/{updated['id']}").status_code == 204
    assert parent_client.get("/api/calendar/events", params=WEEK).json() == []


def test_events_made_on_a_phone_show_up_recurring_ones_read_only(parent_client, caldav_server, db):
    _family_setup(parent_client, caldav_server)
    gezin = next(c for c in caldav_server.client().principal().calendars() if c.get_display_name() == "Gezin")
    start = TOMORROW.strftime("%Y%m%d")
    gezin.save_event(f"""BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//phone//
BEGIN:VEVENT
UID:weekly-1
DTSTART;TZID=Europe/Amsterdam:{start}T190000
DTEND;TZID=Europe/Amsterdam:{start}T200000
RRULE:FREQ=WEEKLY;COUNT=4
SUMMARY:Voetbal
CATEGORIES:Niels
END:VEVENT
END:VCALENDAR
""")
    assert parent_client.post("/api/calendar/sync").status_code == 204
    window = {"start": str(TOMORROW), "end": str(TOMORROW + timedelta(days=22))}
    events = parent_client.get("/api/calendar/events", params=window).json()
    assert [e["title"] for e in events] == ["Voetbal"] * 4  # each weekly occurrence
    assert all(e["recurring"] and not e["editable"] for e in events)
    assert events[0]["start"].endswith("T18:00:00Z")  # 19:00 Amsterdam = 18:00 UTC in winter
    niels = parent_client.get("/api/auth/me").json()["parent"]["id"]
    assert events[0]["profile_ids"] == [niels]  # matched by the category name
    assert parent_client.delete(f"/api/calendar/events/{events[0]['id']}").status_code == 409


def test_creating_events_needs_a_family_calendar(parent_client, caldav_server):
    _connect(parent_client, caldav_server)
    response = parent_client.post("/api/calendar/events", json={"title": "x", "start": f"{TOMORROW}T10:00", "end": f"{TOMORROW}T11:00"})
    assert response.status_code == 409 and response.json()["detail"] == "no_family_calendar"


def test_only_one_family_calendar(parent_client, caldav_server):
    account = _connect(parent_client, caldav_server).json()
    for source in account["sources"]:
        parent_client.put(f"/api/calendar/sources/{source['id']}", json={"profile_id": None, "visible": True, "is_family_target": True})
    sources = parent_client.get("/api/calendar/accounts").json()[0]["sources"]
    assert sum(s["is_family_target"] for s in sources) == 1
