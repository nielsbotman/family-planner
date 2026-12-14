"""Keeps the local Event table in step with the connected calendars.

The wall only ever reads the local table: it stays fast and keeps working when the
internet is down. Sync runs every few minutes in the background and on demand.
"""
import asyncio
import logging
from collections.abc import Callable
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import crypto
from app.config import CALENDAR_SYNC_DAYS_AHEAD, CALENDAR_SYNC_DAYS_BACK, TIMEZONE
from app.models import CalendarAccount, CalendarSource, Event, Profile
from app.services.calendar.base import CalendarConnectionError, CalendarProvider, RemoteEvent
from app.services.calendar.caldav_provider import CalDAVProvider

log = logging.getLogger(__name__)
TZ = ZoneInfo(TIMEZONE)

ProviderFactory = Callable[[CalendarAccount], CalendarProvider]


def default_provider_factory(account: CalendarAccount) -> CalendarProvider:
    if account.provider == "icloud":
        return CalDAVProvider(account.server_url, account.username, crypto.decrypt(account.password_encrypted), TZ)
    raise ValueError(f"Unknown calendar provider: {account.provider}")


# Tests replace this with a fake or a local CalDAV server.
provider_factory: ProviderFactory = default_provider_factory


def sync_window(now: datetime | None = None) -> tuple[datetime, datetime]:
    now = now or datetime.now(timezone.utc)
    return now - timedelta(days=CALENDAR_SYNC_DAYS_BACK), now + timedelta(days=CALENDAR_SYNC_DAYS_AHEAD)


def to_storage(value: datetime, all_day: bool) -> datetime:
    """Timed events → naive UTC. All-day events keep their naive midnight."""
    if all_day:
        return value.replace(tzinfo=None)
    return value.astimezone(timezone.utc).replace(tzinfo=None)


def discover_calendars(db: Session, account: CalendarAccount, provider: CalendarProvider) -> list[CalendarSource]:
    """Add calendars that are new on the server and refresh names. Existing settings are kept."""
    existing = {source.remote_url: source for source in account.sources}
    for remote in provider.list_calendars():
        source = existing.get(remote.url)
        if source is None:
            account.sources.append(CalendarSource(remote_url=remote.url, name=remote.name))
        else:
            source.name = remote.name
    db.flush()
    return account.sources


def _resolve_profiles(source: CalendarSource, remote: RemoteEvent, profiles_by_name: dict[str, int]) -> str:
    """Who an event is for, as a comma-separated id list ("" = everyone)."""
    if source.is_family_target:
        ids = remote.event.profile_ids
        if ids is None:  # created on a phone: fall back to category names, if they match profiles
            ids = [profiles_by_name[c.lower()] for c in remote.event.categories if c.lower() in profiles_by_name]
        return ",".join(str(i) for i in sorted(set(ids)))
    return str(source.profile_id) if source.profile_id else ""


def sync_source(db: Session, source: CalendarSource, provider: CalendarProvider, window: tuple[datetime, datetime]) -> int:
    """Replace the cached events of one calendar within the window. Returns the number of events."""
    start, end = window
    remote_events = provider.fetch_events(source.remote_url, start, end)
    profiles_by_name = {p.name.lower(): p.id for p in db.scalars(select(Profile))}

    # Query the table, not source.events: that relationship can be stale within one session.
    existing = {(e.uid, e.recurrence_id): e for e in db.scalars(select(Event).where(Event.source_id == source.id))}
    seen: set[tuple[str, str]] = set()
    for remote in remote_events:
        parsed = remote.event
        key = (parsed.uid, parsed.recurrence_id)
        if key in seen:
            continue
        seen.add(key)
        event = existing.get(key) or Event(source_id=source.id, uid=parsed.uid, recurrence_id=parsed.recurrence_id)
        event.href = remote.href
        event.title = parsed.title
        event.location = parsed.location
        event.start = to_storage(parsed.start, parsed.all_day)
        event.end = to_storage(parsed.end, parsed.all_day)
        event.all_day = parsed.all_day
        event.recurring = parsed.recurring
        event.profile_ids = _resolve_profiles(source, remote, profiles_by_name)
        if key not in existing:
            db.add(event)

    # Events that disappeared from the server (deleted on a phone) disappear here too.
    for key, event in existing.items():
        if key not in seen:
            db.delete(event)
    db.flush()
    return len(seen)


def sync_account(db: Session, account: CalendarAccount, provider: CalendarProvider | None = None) -> None:
    """Sync every visible calendar of an account. Errors are stored on the account, not raised."""
    provider = provider or provider_factory(account)
    window = sync_window()
    try:
        discover_calendars(db, account, provider)
        for source in account.sources:
            if source.visible:
                sync_source(db, source, provider, window)
            else:
                db.execute(delete(Event).where(Event.source_id == source.id))
        account.last_error = None
    except CalendarConnectionError as exc:
        log.warning("Calendar sync failed for account %s: %s", account.id, exc)
        account.last_error = str(exc)[:500]
    account.last_sync_at = datetime.now(timezone.utc).replace(tzinfo=None)
    db.commit()


def sync_all(db: Session) -> None:
    for account in db.scalars(select(CalendarAccount)).all():
        sync_account(db, account)


async def sync_loop(session_factory, interval_seconds: int, on_synced) -> None:
    """Background task started with the app. Sync runs in a thread: the CalDAV library blocks."""
    def run_once():
        with session_factory() as db:
            sync_all(db)

    while True:
        try:
            await asyncio.to_thread(run_once)
            await on_synced()
        except Exception:  # never let one bad sync stop the loop
            log.exception("Calendar sync loop error")
        await asyncio.sleep(interval_seconds)
