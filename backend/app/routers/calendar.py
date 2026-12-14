import uuid
from datetime import date, datetime, time, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app import crypto
from app.auth import require_parent
from app.db import get_db
from app.models import CalendarAccount, CalendarSource, Event, Profile
from app.realtime import manager
from app.schemas import CalendarAccountIn, CalendarAccountOut, CalendarSourceOut, CalendarSourceUpdate, EventIn, EventOut
from app.services.calendar import sync
from app.services.calendar.base import CalendarConnectionError
from app.services.calendar.caldav_provider import ICLOUD_URL
from app.services.calendar.ical import build_ics

router = APIRouter(prefix="/api/calendar", tags=["calendar"])

# Calls to the calendar server block (network). They run via run_in_threadpool so the
# app keeps serving the wall and WebSocket while iCloud answers.


# --- Accounts and calendars (parents) ----------------------------------------

@router.get("/accounts", response_model=list[CalendarAccountOut])
def list_accounts(db: Session = Depends(get_db), _=Depends(require_parent)):
    return db.scalars(select(CalendarAccount).order_by(CalendarAccount.id)).all()


@router.post("/accounts", response_model=CalendarAccountOut, status_code=201)
async def connect_account(data: CalendarAccountIn, db: Session = Depends(get_db), _=Depends(require_parent)):
    """Check the credentials by listing calendars, then store the account. Calendars start hidden."""
    account = CalendarAccount(
        provider=data.provider,
        server_url=data.server_url or ICLOUD_URL,
        username=data.username,
        password_encrypted=crypto.encrypt(data.password),
    )
    try:
        provider = sync.provider_factory(account)
        await run_in_threadpool(sync.discover_calendars, db, account, provider)
    except CalendarConnectionError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail="connection_failed") from exc
    db.add(account)
    db.commit()
    await manager.broadcast("calendar")
    return account


@router.delete("/accounts/{account_id}", status_code=204)
async def disconnect_account(account_id: int, db: Session = Depends(get_db), _=Depends(require_parent)):
    account = db.get(CalendarAccount, account_id)
    if account is None:
        raise HTTPException(status_code=404)
    db.delete(account)
    db.commit()
    await manager.broadcast("calendar")


@router.put("/sources/{source_id}", response_model=CalendarSourceOut)
async def update_source(source_id: int, data: CalendarSourceUpdate, db: Session = Depends(get_db), _=Depends(require_parent)):
    source = db.get(CalendarSource, source_id)
    if source is None:
        raise HTTPException(status_code=404)
    if data.profile_id is not None and db.get(Profile, data.profile_id) is None:
        raise HTTPException(status_code=422, detail="unknown_profile")
    if data.is_family_target:
        # There is one family calendar: picking a new one un-picks the old one.
        for other in db.scalars(select(CalendarSource).where(CalendarSource.id != source.id)):
            other.is_family_target = False
    source.profile_id = data.profile_id
    source.is_family_target = data.is_family_target
    source.visible = data.visible or data.is_family_target  # the family calendar is always shown
    db.commit()

    await run_in_threadpool(sync.sync_account, db, source.account)
    await manager.broadcast("calendar")
    return source


@router.post("/sync", status_code=204)
async def sync_now(db: Session = Depends(get_db)):
    """The refresh button on the wall. Open to everyone: it only reads."""
    await run_in_threadpool(sync.sync_all, db)
    await manager.broadcast("calendar")


# --- Events --------------------------------------------------------------------

def _family_source(db: Session) -> CalendarSource:
    source = db.scalar(select(CalendarSource).where(CalendarSource.is_family_target.is_(True)))
    if source is None:
        raise HTTPException(status_code=409, detail="no_family_calendar")
    return source


def _to_out(event: Event) -> EventOut:
    if event.all_day:
        start, end = event.start.date().isoformat(), (event.end.date() - timedelta(days=1)).isoformat()
    else:
        start, end = event.start.isoformat() + "Z", event.end.isoformat() + "Z"
    return EventOut(
        id=event.id,
        source_id=event.source_id,
        title=event.title,
        location=event.location,
        start=start,
        end=max(start, end),
        all_day=event.all_day,
        recurring=event.recurring,
        profile_ids=[int(i) for i in event.profile_ids.split(",") if i],
        editable=event.source.is_family_target and not event.recurring,
    )


@router.get("/events", response_model=list[EventOut])
def list_events(start: date, end: date, db: Session = Depends(get_db)):
    """Events overlapping the house-time dates [start, end), from visible calendars only."""
    start_utc = datetime.combine(start, time.min, sync.TZ).astimezone(timezone.utc).replace(tzinfo=None)
    end_utc = datetime.combine(end, time.min, sync.TZ).astimezone(timezone.utc).replace(tzinfo=None)
    start_day, end_day = datetime.combine(start, time.min), datetime.combine(end, time.min)
    query = (
        select(Event)
        .join(CalendarSource)
        .where(CalendarSource.visible.is_(True))
        .where(or_(
            and_(Event.all_day.is_(False), Event.start < end_utc, Event.end > start_utc),
            and_(Event.all_day.is_(True), Event.start < end_day, Event.end > start_day),
        ))
        .order_by(Event.all_day.desc(), Event.start)
    )
    return [_to_out(e) for e in db.scalars(query)]


def _build(db: Session, data: EventIn, uid: str) -> str:
    try:
        if data.all_day:
            first, last = date.fromisoformat(data.start), date.fromisoformat(data.end)
            start, end = first, max(first, last) + timedelta(days=1)
        else:
            start = datetime.fromisoformat(data.start).replace(tzinfo=sync.TZ)
            end = datetime.fromisoformat(data.end).replace(tzinfo=sync.TZ)
            if end <= start:
                raise HTTPException(status_code=422, detail="end_before_start")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="invalid_date") from exc

    profiles = [db.get(Profile, pid) for pid in data.profile_ids]
    if any(p is None for p in profiles):
        raise HTTPException(status_code=422, detail="unknown_profile")
    return build_ics(
        uid=uid, title=data.title, start=start, end=end, all_day=data.all_day, location=data.location or None,
        profile_ids=[p.id for p in profiles], profile_names=[p.name for p in profiles],
    )


async def _write_and_resync(db: Session, source: CalendarSource, action) -> None:
    provider = sync.provider_factory(source.account)

    def write_then_refresh():
        action(provider)
        sync.sync_source(db, source, provider, sync.sync_window())
        db.commit()

    try:
        await run_in_threadpool(write_then_refresh)
    except CalendarConnectionError as exc:
        db.rollback()
        raise HTTPException(status_code=502, detail="calendar_unreachable") from exc
    await manager.broadcast("calendar")


@router.post("/events", status_code=204)
async def create_event(data: EventIn, db: Session = Depends(get_db), _=Depends(require_parent)):
    """Written to the shared family calendar, so the co-parent sees it on their phone."""
    source = _family_source(db)
    ics = _build(db, data, uid=f"{uuid.uuid4()}@family-planner")
    await _write_and_resync(db, source, lambda p: p.create_event(source.remote_url, ics))


def _editable_event(db: Session, event_id: int) -> Event:
    event = db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=404)
    if not (event.source.is_family_target and not event.recurring):
        raise HTTPException(status_code=409, detail="read_only_event")
    return event


@router.put("/events/{event_id}", status_code=204)
async def update_event(event_id: int, data: EventIn, db: Session = Depends(get_db), _=Depends(require_parent)):
    event = _editable_event(db, event_id)
    ics = _build(db, data, uid=event.uid)
    href, calendar_url = event.href, event.source.remote_url
    await _write_and_resync(db, event.source, lambda p: p.update_event(calendar_url, href, ics))


@router.delete("/events/{event_id}", status_code=204)
async def delete_event(event_id: int, db: Session = Depends(get_db), _=Depends(require_parent)):
    event = _editable_event(db, event_id)
    href, calendar_url = event.href, event.source.remote_url
    await _write_and_resync(db, event.source, lambda p: p.delete_event(calendar_url, href))
