"""Points rules: earning for routine steps, spending on rewards.

All functions take a session and leave committing to the caller, so a router can
complete a step and award its points in one transaction.
"""
from datetime import date, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    PointsEntry,
    RewardRequest,
    RewardRequestStatus,
    RoutineStep,
    StepCompletion,
)


class PointsError(Exception):
    """A points rule was broken, e.g. spending more than the balance."""


def balance(db: Session, profile_id: int) -> int:
    total = db.scalar(select(func.coalesce(func.sum(PointsEntry.amount), 0)).where(PointsEntry.profile_id == profile_id))
    return int(total)


def complete_step(db: Session, step: RoutineStep, profile_id: int, day: date) -> StepCompletion:
    """Tick off a step and award its points. Ticking the same step twice on one day awards nothing extra."""
    existing = db.scalar(select(StepCompletion).where(StepCompletion.step_id == step.id, StepCompletion.day == day))
    if existing:
        return existing

    completion = StepCompletion(step_id=step.id, profile_id=profile_id, day=day)
    db.add(completion)
    db.add(PointsEntry(profile_id=profile_id, amount=step.points, reason="step", reference_id=step.id))
    db.flush()
    return completion


def undo_step(db: Session, step: RoutineStep, day: date) -> bool:
    """Undo a tick (a mis-tap). Removes the completion and books the points back. Returns False if nothing to undo."""
    completion = db.scalar(select(StepCompletion).where(StepCompletion.step_id == step.id, StepCompletion.day == day))
    if completion is None:
        return False

    db.add(PointsEntry(profile_id=completion.profile_id, amount=-step.points, reason="step_undo", reference_id=step.id))
    db.delete(completion)
    db.flush()
    return True


def request_reward(db: Session, profile_id: int, reward_id: int, cost: int) -> RewardRequest:
    """A child asks for a reward on the wall. Only allowed once they have saved enough points."""
    if balance(db, profile_id) < cost:
        raise PointsError("not_enough_points")

    request = RewardRequest(profile_id=profile_id, reward_id=reward_id)
    db.add(request)
    db.flush()
    return request


def approve_request(db: Session, request: RewardRequest) -> RewardRequest:
    """A parent approves: the points are spent. The balance is re-checked, it may have changed since asking."""
    if request.status != RewardRequestStatus.pending:
        raise PointsError("already_decided")
    cost = request.reward.cost
    if balance(db, request.profile_id) < cost:
        raise PointsError("not_enough_points")

    db.add(PointsEntry(profile_id=request.profile_id, amount=-cost, reason="reward", reference_id=request.id))
    request.status = RewardRequestStatus.approved
    request.decided_at = datetime.now()
    db.flush()
    return request


def reject_request(db: Session, request: RewardRequest) -> RewardRequest:
    if request.status != RewardRequestStatus.pending:
        raise PointsError("already_decided")
    request.status = RewardRequestStatus.rejected
    request.decided_at = datetime.now()
    db.flush()
    return request
