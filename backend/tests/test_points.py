"""Rules of the points ledger: no double awards, no spending what you don't have."""
from datetime import date

import pytest

from app.models import PointsEntry, RewardRequestStatus
from app.services import points

TODAY = date(2026, 12, 14)


def test_completing_a_step_awards_its_points(db, child, routine):
    points.complete_step(db, routine.steps[0], child.id, TODAY)
    assert points.balance(db, child.id) == 2


def test_completing_the_same_step_twice_on_one_day_awards_once(db, child, routine):
    points.complete_step(db, routine.steps[0], child.id, TODAY)
    points.complete_step(db, routine.steps[0], child.id, TODAY)
    assert points.balance(db, child.id) == 2


def test_same_step_on_the_next_day_awards_again(db, child, routine):
    points.complete_step(db, routine.steps[0], child.id, TODAY)
    points.complete_step(db, routine.steps[0], child.id, date(2026, 12, 15))
    assert points.balance(db, child.id) == 4


def test_undo_books_points_back_and_keeps_the_ledger_append_only(db, child, routine):
    points.complete_step(db, routine.steps[0], child.id, TODAY)
    assert points.undo_step(db, routine.steps[0], TODAY) is True
    assert points.balance(db, child.id) == 0
    assert db.query(PointsEntry).count() == 2  # +2 and -2, nothing deleted


def test_undo_without_completion_does_nothing(db, child, routine):
    assert points.undo_step(db, routine.steps[0], TODAY) is False
    assert points.balance(db, child.id) == 0


def test_request_reward_needs_enough_points(db, child, reward):
    with pytest.raises(points.PointsError):
        points.request_reward(db, child.id, reward.id, reward.cost)


def test_approve_spends_points(db, child, routine, reward):
    for step in routine.steps:
        points.complete_step(db, step, child.id, TODAY)
    request = points.request_reward(db, child.id, reward.id, reward.cost)
    db.refresh(request)
    points.approve_request(db, request)
    assert request.status == RewardRequestStatus.approved
    assert points.balance(db, child.id) == 0


def test_approve_rechecks_balance(db, child, routine, reward):
    for step in routine.steps:
        points.complete_step(db, step, child.id, TODAY)
    request = points.request_reward(db, child.id, reward.id, reward.cost)
    db.refresh(request)
    points.undo_step(db, routine.steps[0], TODAY)  # balance drops to 1 after asking
    with pytest.raises(points.PointsError):
        points.approve_request(db, request)


def test_a_request_can_only_be_decided_once(db, child, routine, reward):
    for step in routine.steps:
        points.complete_step(db, step, child.id, TODAY)
    request = points.request_reward(db, child.id, reward.id, reward.cost)
    db.refresh(request)
    points.reject_request(db, request)
    with pytest.raises(points.PointsError):
        points.approve_request(db, request)
    assert points.balance(db, child.id) == 3
