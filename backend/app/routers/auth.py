from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import clear_session, current_parent, hash_pin, set_session, verify_pin
from app.db import get_db
from app.models import Profile, Role
from app.realtime import manager
from app.routers.profiles import to_out
from app.schemas import LoginIn, MeOut, ProfileIn

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _needs_setup(db: Session) -> bool:
    return db.scalar(select(Profile).where(Profile.role == Role.parent, Profile.pin_hash.is_not(None))) is None


@router.get("/me", response_model=MeOut)
def me(db: Session = Depends(get_db), parent: Profile | None = Depends(current_parent)):
    return MeOut(parent=to_out(db, parent) if parent else None, needs_setup=_needs_setup(db))


@router.post("/setup", response_model=MeOut)
async def setup(data: ProfileIn, response: Response, db: Session = Depends(get_db)):
    """First run only: create the first parent with a PIN and log them in."""
    if not _needs_setup(db):
        raise HTTPException(status_code=409, detail="already_set_up")
    if data.role != Role.parent or not data.pin:
        raise HTTPException(status_code=422, detail="first_profile_must_be_parent_with_pin")
    parent = Profile(
        name=data.name, role=Role.parent, color=data.color, avatar_emoji=data.avatar_emoji,
        age_mode=data.age_mode, sort_order=data.sort_order, pin_hash=hash_pin(data.pin),
    )
    db.add(parent)
    db.commit()
    set_session(response, parent.id)
    await manager.broadcast("profiles")
    return MeOut(parent=to_out(db, parent), needs_setup=False)


@router.post("/login", response_model=MeOut)
def login(data: LoginIn, response: Response, db: Session = Depends(get_db)):
    profile = db.get(Profile, data.profile_id)
    if profile is None or profile.role != Role.parent or not profile.pin_hash or not verify_pin(data.pin, profile.pin_hash):
        raise HTTPException(status_code=401, detail="wrong_pin")
    set_session(response, profile.id, remember=data.remember)
    return MeOut(parent=to_out(db, profile), needs_setup=False)


@router.post("/logout", status_code=204)
def logout(response: Response):
    clear_session(response)
