"""Sync rules, with a fake provider: no network, fully predictable."""
from datetime import datetime, timedelta, timezone

from app import crypto
from app.models import CalendarAccount, CalendarSource, Event, Profile, Role
from app.services.calendar import sync
from app.services.calendar.base import CalendarConnectionError, RemoteCalendar, RemoteEvent
from app.services.calendar.ical import ParsedEvent

SOON = datetime.now(timezone.utc).replace(microsecond=0) + timedelta(days=1)


class FakeProvider:
    def __init__(self, events_by_calendar: dict[str, list[RemoteEvent]], fail: bool = False):
        self.events_by_calendar = events_by_calendar
        self.fail = fail

    def list_calendars(self):
        if self.fail:
            raise CalendarConnectionError("401 Unauthorized")
        return [RemoteCalendar(url=url, name=url.upper()) for url in self.events_by_calendar]

    def fetch_events(self, calendar_url, start, end):
        return self.events_by_calendar[calendar_url]


def _remote(uid: str, title: str = "Event", **kwargs) -> RemoteEvent:
    return RemoteEvent(href=f"/{uid}.ics", event=ParsedEvent(
        uid=uid, title=title, start=SOON, end=SOON + timedelta(hours=1), all_day=False, **kwargs))


def _account(db) -> CalendarAccount:
    account = CalendarAccount(provider="icloud", server_url="x", username="u", password_encrypted=crypto.encrypt("p"))
    db.add(account)
    db.commit()
    return account


def test_new_calendars_are_discovered_hidden_and_settings_are_kept(db):
    account = _account(db)
    provider = FakeProvider({"family": [], "work": []})
    sync.sync_account(db, account, provider)
    assert {s.remote_url: s.visible for s in account.sources} == {"family": False, "work": False}

    account.sources[0].visible = True
    sync.sync_account(db, account, provider)
    assert account.sources[0].visible is True
    assert len(account.sources) == 2


def test_events_follow_the_server_including_deletions(db, child):
    account = _account(db)
    provider = FakeProvider({"work": [_remote("a", "Meeting"), _remote("b", "Lunch")]})
    sync.sync_account(db, account, provider)
    source = account.sources[0]
    source.visible, source.profile_id = True, child.id

    sync.sync_account(db, account, provider)
    assert sorted(e.title for e in db.query(Event)) == ["Lunch", "Meeting"]
    assert {e.profile_ids for e in db.query(Event)} == {str(child.id)}  # a person's calendar → their colour

    provider.events_by_calendar["work"] = [_remote("a", "Meeting (moved)")]
    sync.sync_account(db, account, provider)
    assert [e.title for e in db.query(Event)] == ["Meeting (moved)"]


def test_family_calendar_uses_tags_then_category_names(db, child):
    parent = Profile(name="Niels", role=Role.parent, color="#3B82F6")
    db.add(parent)
    db.commit()
    account = _account(db)
    provider = FakeProvider({"family": [
        _remote("tagged", profile_ids=[child.id]),
        _remote("from-phone", categories=["niels"]),  # matched by name, case-insensitive
        _remote("everyone"),
    ]})
    sync.sync_account(db, account, provider)
    account.sources[0].is_family_target = True
    account.sources[0].visible = True
    sync.sync_account(db, account, provider)

    by_uid = {e.uid: e.profile_ids for e in db.query(Event)}
    assert by_uid == {"tagged": str(child.id), "from-phone": str(parent.id), "everyone": ""}


def test_hiding_a_calendar_removes_its_events(db):
    account = _account(db)
    provider = FakeProvider({"work": [_remote("a")]})
    sync.sync_account(db, account, provider)
    account.sources[0].visible = True
    sync.sync_account(db, account, provider)
    assert db.query(Event).count() == 1

    account.sources[0].visible = False
    sync.sync_account(db, account, provider)
    assert db.query(Event).count() == 0


def test_connection_errors_are_stored_not_raised(db):
    account = _account(db)
    sync.sync_account(db, account, FakeProvider({}, fail=True))
    assert account.last_error == "401 Unauthorized"
    assert account.last_sync_at is not None
    assert db.query(CalendarSource).count() == 0
