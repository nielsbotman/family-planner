"""Reading and writing .ics data: time zones, all-day events and who an event is for."""
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from icalendar import Calendar

from app.services.calendar.ical import build_ics, parse_component

TZ = ZoneInfo("Europe/Amsterdam")


def _parse(ics: str):
    return parse_component(next(iter(Calendar.from_ical(ics).walk("VEVENT"))), TZ)


def test_timed_event_round_trip_keeps_house_time_and_people():
    ics = build_ics(
        uid="a1", title="Zwemles", start=datetime(2026, 12, 15, 10, 0, tzinfo=TZ), end=datetime(2026, 12, 15, 11, 0, tzinfo=TZ),
        all_day=False, location="Zwembad", profile_ids=[1, 3], profile_names=["Niels", "Kind"],
    )
    assert "BEGIN:VTIMEZONE" in ics  # Apple Calendar needs the zone definition
    event = _parse(ics)
    assert event.title == "Zwemles" and event.location == "Zwembad"
    assert event.start.astimezone(timezone.utc) == datetime(2026, 12, 15, 9, 0, tzinfo=timezone.utc)
    assert event.profile_ids == [1, 3]
    assert event.categories == ["Niels", "Kind"]
    assert event.all_day is False and event.recurring is False


def test_all_day_event_round_trip():
    ics = build_ics(uid="a2", title="Vakantie", start=date(2026, 12, 24), end=date(2026, 12, 27), all_day=True,
                    location=None, profile_ids=[], profile_names=[])
    event = _parse(ics)
    assert event.all_day is True
    assert event.start == datetime(2026, 12, 24) and event.end == datetime(2026, 12, 27)
    assert event.profile_ids is None  # untagged = everyone


def test_phone_event_without_planner_tags():
    ics = """BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:phone-1
DTSTART:20261215T080000
DURATION:PT30M
SUMMARY:Oppas
CATEGORIES:kind
END:VEVENT
END:VCALENDAR
"""
    event = _parse(ics)
    assert event.start == datetime(2026, 12, 15, 8, 0, tzinfo=TZ)  # floating time = house time
    assert (event.end - event.start).total_seconds() == 1800
    assert event.profile_ids is None and event.categories == ["kind"]


def test_recurring_marker():
    ics = """BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:rec
DTSTART;VALUE=DATE:20261214
RRULE:FREQ=WEEKLY
SUMMARY:Oud papier
END:VEVENT
END:VCALENDAR
"""
    event = _parse(ics)
    assert event.recurring is True and event.all_day is True
    assert event.end == datetime(2026, 12, 15)  # all-day without DTEND lasts one day
