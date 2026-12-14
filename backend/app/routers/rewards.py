from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import require_parent
from app.db import get_db
from app.models import Profile, Reward, RewardRequest, RewardRequestStatus
from app.realtime import manager
from app.schemas import RewardIn, RewardOut, RewardRequestIn, RewardRequestOut
from app.services import points

router = APIRouter(prefix="/api/rewards", tags=["rewards"])


@router.get("", response_model=list[RewardOut])
def list_rewards(include_inactive: bool = False, db: Session = Depends(get_db)):
    query = select(Reward).order_by(Reward.cost)
    if not include_inactive:
        query = query.where(Reward.active.is_(True))
    return db.scalars(query).all()


@router.post("", response_model=RewardOut, status_code=201)
async def create_reward(data: RewardIn, db: Session = Depends(get_db), _=Depends(require_parent)):
    reward = Reward(**data.model_dump())
    db.add(reward)
    db.commit()
    await manager.broadcast("rewards")
    return reward


@router.put("/{reward_id}", response_model=RewardOut)
async def update_reward(reward_id: int, data: RewardIn, db: Session = Depends(get_db), _=Depends(require_parent)):
    reward = db.get(Reward, reward_id)
    if reward is None:
        raise HTTPException(status_code=404)
    for key, value in data.model_dump().items():
        setattr(reward, key, value)
    db.commit()
    await manager.broadcast("rewards")
    return reward


@router.get("/requests", response_model=list[RewardRequestOut])
def list_requests(status: RewardRequestStatus | None = None, profile_id: int | None = None, db: Session = Depends(get_db)):
    query = select(RewardRequest).order_by(RewardRequest.requested_at.desc())
    if status:
        query = query.where(RewardRequest.status == status)
    if profile_id:
        query = query.where(RewardRequest.profile_id == profile_id)
    return db.scalars(query).all()


@router.post("/requests", response_model=RewardRequestOut, status_code=201)
async def create_request(data: RewardRequestIn, db: Session = Depends(get_db)):
    """Open to the wall tablet: a child asks for a reward. A parent approves on their phone."""
    reward = db.get(Reward, data.reward_id)
    if reward is None or not reward.active or db.get(Profile, data.profile_id) is None:
        raise HTTPException(status_code=404)
    already_pending = db.scalar(
        select(RewardRequest).where(
            RewardRequest.profile_id == data.profile_id,
            RewardRequest.reward_id == data.reward_id,
            RewardRequest.status == RewardRequestStatus.pending,
        )
    )
    if already_pending:
        return already_pending
    try:
        request = points.request_reward(db, data.profile_id, reward.id, reward.cost)
    except points.PointsError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    db.commit()
    await manager.broadcast("rewards")
    return request


async def _decide(request_id: int, approve: bool, db: Session) -> RewardRequest:
    request = db.get(RewardRequest, request_id)
    if request is None:
        raise HTTPException(status_code=404)
    try:
        if approve:
            points.approve_request(db, request)
        else:
            points.reject_request(db, request)
    except points.PointsError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    db.commit()
    await manager.broadcast("rewards")
    await manager.broadcast("progress")
    return request


@router.post("/requests/{request_id}/approve", response_model=RewardRequestOut)
async def approve(request_id: int, db: Session = Depends(get_db), _=Depends(require_parent)):
    return await _decide(request_id, True, db)


@router.post("/requests/{request_id}/reject", response_model=RewardRequestOut)
async def reject(request_id: int, db: Session = Depends(get_db), _=Depends(require_parent)):
    return await _decide(request_id, False, db)
