"""Starter content so the wall screen is useful on day one. Only runs on an empty database.

Creates one child profile with morning/evening routines and a few rewards. Parents
create themselves through the first-run setup screen (they need a PIN).
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AgeMode, Profile, Reward, Role, Routine, RoutineStep, TimeOfDay

MORNING = [
    ("Plassen", "Go potty", "🚽"),
    ("Aankleden", "Get dressed", "👕"),
    ("Ontbijten", "Eat breakfast", "🥣"),
    ("Tanden poetsen", "Brush teeth", "🪥"),
    ("Schoenen aan", "Shoes on", "👟"),
]
EVENING = [
    ("Speelgoed opruimen", "Tidy up toys", "🧸"),
    ("In bad", "Bath time", "🛁"),
    ("Pyjama aan", "Pyjamas on", "🌙"),
    ("Tanden poetsen", "Brush teeth", "🪥"),
    ("Boekje lezen", "Read a book", "📖"),
]
REWARDS = [
    ("Sticker uitkiezen", "Pick a sticker", "🌟", 5),
    ("Extra verhaaltje", "Extra bedtime story", "📚", 10),
    ("Pannenkoeken bakken", "Make pancakes together", "🥞", 25),
    ("Naar de speeltuin", "Trip to the playground", "🛝", 40),
]


def _steps(items: list[tuple[str, str, str]]) -> list[RoutineStep]:
    return [RoutineStep(position=i, label_nl=nl, label_en=en, emoji=emoji, points=1) for i, (nl, en, emoji) in enumerate(items)]


def seed_if_empty(db: Session) -> None:
    if db.scalar(select(Profile).limit(1)) is not None:
        return

    child = Profile(name="Kind", role=Role.child, color="#F59E0B", avatar_emoji="🦁", age_mode=AgeMode.pre_reader, sort_order=10)
    db.add(child)
    db.flush()
    db.add_all([
        Routine(profile_id=child.id, name_nl="Ochtend", name_en="Morning", time_of_day=TimeOfDay.morning, steps=_steps(MORNING)),
        Routine(profile_id=child.id, name_nl="Avond", name_en="Evening", time_of_day=TimeOfDay.evening, steps=_steps(EVENING)),
    ])
    db.add_all([Reward(name_nl=nl, name_en=en, emoji=emoji, cost=cost) for nl, en, emoji, cost in REWARDS])
    db.commit()
