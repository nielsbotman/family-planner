from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import hash_pin, require_parent
from app.db import get_db
from app.models import Profile, Role
from app.realtime import manager
from app.schemas import ProfileIn, ProfileOut
from app.services.points import balance

router = APIRouter(prefix="/api/profiles", tags=["profiles"])


def to_out(db: Session, profile: Profile) -> ProfileOut:
    return ProfileOut(
        id=profile.id,
        name=profile.name,
        role=profile.role,
        color=profile.color,
        avatar_emoji=profile.avatar_emoji,
        avatar_url=profile.avatar_url,
        age_mode=profile.age_mode,
        hidden=profile.hidden,
        sort_order=profile.sort_order,
        has_pin=profile.pin_hash is not None,
        points=balance(db, profile.id),
    )


def _apply(profile: Profile, data: ProfileIn) -> None:
    for field in ("name", "role", "color", "avatar_emoji", "avatar_url", "age_mode", "hidden", "sort_order"):
        setattr(profile, field, getattr(data, field))
    if data.pin:
        if data.role != Role.parent:
            raise HTTPException(status_code=422, detail="only_parents_have_a_pin")
        profile.pin_hash = hash_pin(data.pin)


@router.get("", response_model=list[ProfileOut])
def list_profiles(db: Session = Depends(get_db)):
    profiles = db.scalars(select(Profile).order_by(Profile.sort_order, Profile.id))
    return [to_out(db, p) for p in profiles]


@router.post("", response_model=ProfileOut, status_code=201)
async def create_profile(data: ProfileIn, db: Session = Depends(get_db), _=Depends(require_parent)):
    profile = Profile()
    _apply(profile, data)
    db.add(profile)
    db.commit()
    await manager.broadcast("profiles")
    return to_out(db, profile)


@router.put("/{profile_id}", response_model=ProfileOut)
async def update_profile(profile_id: int, data: ProfileIn, db: Session = Depends(get_db), _=Depends(require_parent)):
    profile = db.get(Profile, profile_id)
    if profile is None:
        raise HTTPException(status_code=404)
    _apply(profile, data)
    db.commit()
    await manager.broadcast("profiles")
    return to_out(db, profile)


@router.delete("/{profile_id}", status_code=204)
async def delete_profile(profile_id: int, db: Session = Depends(get_db), parent: Profile = Depends(require_parent)):
    profile = db.get(Profile, profile_id)
    if profile is None:
        raise HTTPException(status_code=404)
    if profile.id == parent.id:
        raise HTTPException(status_code=409, detail="cannot_delete_yourself")
    db.delete(profile)
    db.commit()
    await manager.broadcast("profiles")
