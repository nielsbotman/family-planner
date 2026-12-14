from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import require_parent
from app.db import get_db
from app.models import Profile, Routine, RoutineStep, StepCompletion
from app.realtime import manager
from app.schemas import (
    RoutineIn,
    RoutineOut,
    RoutineTodayOut,
    StepOut,
    StepTodayOut,
    StepToggleOut,
)
from app.services import points

router = APIRouter(prefix="/api/routines", tags=["routines"])


def to_out(routine: Routine) -> RoutineOut:
    return RoutineOut(
        id=routine.id,
        profile_id=routine.profile_id,
        name_nl=routine.name_nl,
        name_en=routine.name_en,
        time_of_day=routine.time_of_day,
        weekdays=[int(d) for d in routine.weekdays.split(",") if d],
        steps=[StepOut.model_validate(s) for s in routine.steps],
    )


def _done_step_ids(db: Session, routine_ids: list[int], day: date) -> set[int]:
    rows = db.execute(
        select(StepCompletion.step_id)
        .join(RoutineStep, RoutineStep.id == StepCompletion.step_id)
        .where(RoutineStep.routine_id.in_(routine_ids), StepCompletion.day == day)
    )
    return {row.step_id for row in rows}


def _today_out(routine: Routine, done_ids: set[int]) -> RoutineTodayOut:
    steps = [StepTodayOut(**StepOut.model_validate(s).model_dump(), done=s.id in done_ids) for s in routine.steps]
    return RoutineTodayOut(
        id=routine.id,
        profile_id=routine.profile_id,
        name_nl=routine.name_nl,
        name_en=routine.name_en,
        time_of_day=routine.time_of_day,
        steps=steps,
        done=bool(steps) and all(s.done for s in steps),
    )


def _apply(db: Session, routine: Routine, data: RoutineIn) -> None:
    if db.get(Profile, data.profile_id) is None:
        raise HTTPException(status_code=422, detail="unknown_profile")
    routine.profile_id = data.profile_id
    routine.name_nl = data.name_nl
    routine.name_en = data.name_en
    routine.time_of_day = data.time_of_day
    routine.weekdays = ",".join(str(d) for d in sorted(set(data.weekdays)) if 1 <= d <= 7)
    # Steps are replaced as a whole: the editor always sends the full ordered list.
    routine.steps = [RoutineStep(position=i, **step.model_dump()) for i, step in enumerate(data.steps)]


@router.get("", response_model=list[RoutineOut])
def list_routines(db: Session = Depends(get_db)):
    return [to_out(r) for r in db.scalars(select(Routine).order_by(Routine.profile_id, Routine.id))]


@router.get("/today", response_model=list[RoutineTodayOut])
def routines_today(profile_id: int, db: Session = Depends(get_db)):
    """What a profile has to do today, with ticked steps marked. Used by the wall screen."""
    today = date.today()
    routines = [r for r in db.scalars(select(Routine).where(Routine.profile_id == profile_id)) if r.runs_on(today)]
    done_ids = _done_step_ids(db, [r.id for r in routines], today)
    order = {"morning": 0, "afternoon": 1, "evening": 2}
    routines.sort(key=lambda r: order[r.time_of_day.value])
    return [_today_out(r, done_ids) for r in routines]


@router.post("", response_model=RoutineOut, status_code=201)
async def create_routine(data: RoutineIn, db: Session = Depends(get_db), _=Depends(require_parent)):
    routine = Routine()
    _apply(db, routine, data)
    db.add(routine)
    db.commit()
    await manager.broadcast("routines")
    return to_out(routine)


@router.put("/{routine_id}", response_model=RoutineOut)
async def update_routine(routine_id: int, data: RoutineIn, db: Session = Depends(get_db), _=Depends(require_parent)):
    routine = db.get(Routine, routine_id)
    if routine is None:
        raise HTTPException(status_code=404)
    _apply(db, routine, data)
    db.commit()
    await manager.broadcast("routines")
    return to_out(routine)


@router.delete("/{routine_id}", status_code=204)
async def delete_routine(routine_id: int, db: Session = Depends(get_db), _=Depends(require_parent)):
    routine = db.get(Routine, routine_id)
    if routine is None:
        raise HTTPException(status_code=404)
    db.delete(routine)
    db.commit()
    await manager.broadcast("routines")


async def _toggle(step_id: int, done: bool, db: Session) -> StepToggleOut:
    step = db.get(RoutineStep, step_id)
    if step is None:
        raise HTTPException(status_code=404)
    profile_id = step.routine.profile_id
    today = date.today()
    if done:
        points.complete_step(db, step, profile_id, today)
    else:
        points.undo_step(db, step, today)
    db.commit()

    done_ids = _done_step_ids(db, [step.routine_id], today)
    await manager.broadcast("progress")
    return StepToggleOut(
        step_id=step.id,
        done=step.id in done_ids,
        points=points.balance(db, profile_id),
        routine_done=all(s.id in done_ids for s in step.routine.steps),
    )


@router.post("/steps/{step_id}/complete", response_model=StepToggleOut)
async def complete_step(step_id: int, db: Session = Depends(get_db)):
    """Open to the wall tablet: kids tick their own steps."""
    return await _toggle(step_id, True, db)


@router.post("/steps/{step_id}/undo", response_model=StepToggleOut)
async def undo_step(step_id: int, db: Session = Depends(get_db)):
    return await _toggle(step_id, False, db)
