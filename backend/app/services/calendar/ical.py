"""Reading and writing iCalendar (.ics) data, independent of where it comes from.

Who an event is for is stored in the event itself, so it survives a round trip through
iCloud and shows up on the parents' phones too:
  CATEGORIES:Niels,Kind              (readable in Apple Calendar)
  X-FAMILY-PLANNER-PROFILES:1,3      (stable profile ids; names may change)
"""
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from icalendar import Calendar
from icalendar import Event as ICalEvent

PROFILES_PROPERTY = "X-FAMILY-PLANNER-PROFILES"
PRODID = "-//Family Planner//NL"


@dataclass
class ParsedEvent:
    uid: str
    title: str
    start: datetime  # timed: aware datetime; all-day: naive midnight of the first day
    end: datetime  # timed: aware datetime; all-day: naive midnight of the day after the last day
    all_day: bool
    recurrence_id: str = ""
    recurring: bool = False
    location: str | None = None
    categories: list[str] = field(default_factory=list)
    profile_ids: list[int] | None = None  # None = not tagged by the planner


def _as_datetime(value: date | datetime, tz: ZoneInfo) -> datetime:
    if isinstance(value, datetime):
        # Floating times (no zone) are read as house time.
        return value if value.tzinfo else value.replace(tzinfo=tz)
    return datetime.combine(value, time.min)


def _categories(component) -> list[str]:
    raw = component.get("CATEGORIES")
    if raw is None:
        return []
    groups = raw if isinstance(raw, list) else [raw]
    return [str(c) for group in groups for c in group.cats]


def _profile_ids(component) -> list[int] | None:
    raw = component.get(PROFILES_PROPERTY)
    if raw is None:
        return None
    return [int(part) for part in str(raw).split(",") if part.strip().isdigit()]


def parse_component(component, tz: ZoneInfo) -> ParsedEvent:
    """Turn one VEVENT (e.g. one expanded occurrence) into a ParsedEvent."""
    dtstart = component.get("DTSTART").dt
    all_day = not isinstance(dtstart, datetime)
    start = _as_datetime(dtstart, tz)

    if component.get("DTEND") is not None:
        end = _as_datetime(component.get("DTEND").dt, tz)
    elif component.get("DURATION") is not None:
        end = start + component.get("DURATION").dt
    else:
        end = start + (timedelta(days=1) if all_day else timedelta(0))

    recurrence = component.get("RECURRENCE-ID")
    recurrence_id = ""
    if recurrence is not None:
        value = recurrence.dt
        recurrence_id = value.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ") if isinstance(value, datetime) and value.tzinfo else value.isoformat()

    return ParsedEvent(
        uid=str(component.get("UID")),
        title=str(component.get("SUMMARY", "")),
        start=start,
        end=end,
        all_day=all_day,
        recurrence_id=recurrence_id,
        recurring=recurrence is not None or component.get("RRULE") is not None,
        location=str(component["LOCATION"]) if component.get("LOCATION") else None,
        categories=_categories(component),
        profile_ids=_profile_ids(component),
    )


def build_ics(
    *,
    uid: str,
    title: str,
    start: datetime | date,
    end: datetime | date,
    all_day: bool,
    location: str | None,
    profile_ids: list[int],
    profile_names: list[str],
) -> str:
    """A complete VCALENDAR with one VEVENT. Timed start/end must be aware datetimes in house time."""
    event = ICalEvent()
    event.add("uid", uid)
    event.add("summary", title)
    event.add("dtstamp", datetime.now(timezone.utc))
    if all_day:
        event.add("dtstart", start if not isinstance(start, datetime) else start.date())
        event.add("dtend", end if not isinstance(end, datetime) else end.date())
    else:
        event.add("dtstart", start)
        event.add("dtend", end)
    if location:
        event.add("location", location)
    if profile_ids:
        event.add("categories", profile_names)
        event.add(PROFILES_PROPERTY, ",".join(str(i) for i in profile_ids))

    calendar = Calendar()
    calendar.add("prodid", PRODID)
    calendar.add("version", "2.0")
    calendar.add_component(event)
    calendar.add_missing_timezones()
    return calendar.to_ical().decode()
