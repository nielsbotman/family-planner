"""Database models.

Points are stored as an append-only ledger (PointsEntry). A balance is always the
sum of a profile's entries, so points can never silently disappear or be counted twice.
"""
import enum
from datetime import date, datetime

from sqlalchemy import Date, DateTime, Enum, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class Role(str, enum.Enum):
    parent = "parent"
    child = "child"


class AgeMode(str, enum.Enum):
    """How a profile experiences the wall screen. Changes as the kids grow up."""

    pre_reader = "pre_reader"  # pictures + audio, points shown as stars in a jar
    early_reader = "early_reader"  # pictures + words
    reader = "reader"  # lists, numeric points


class TimeOfDay(str, enum.Enum):
    morning = "morning"
    afternoon = "afternoon"
    evening = "evening"


class RewardRequestStatus(str, enum.Enum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"


class Profile(Base):
    __tablename__ = "profiles"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(50))
    role: Mapped[Role] = mapped_column(Enum(Role))
    color: Mapped[str] = mapped_column(String(7))  # hex, e.g. "#F59E0B"
    avatar_emoji: Mapped[str] = mapped_column(String(16), default="🙂")
    avatar_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    age_mode: Mapped[AgeMode] = mapped_column(Enum(AgeMode), default=AgeMode.reader)
    hidden: Mapped[bool] = mapped_column(default=False)  # e.g. the baby, until ready
    pin_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)  # parents only
    sort_order: Mapped[int] = mapped_column(default=0)

    routines: Mapped[list["Routine"]] = relationship(back_populates="profile", cascade="all, delete-orphan")


class Routine(Base):
    __tablename__ = "routines"

    id: Mapped[int] = mapped_column(primary_key=True)
    profile_id: Mapped[int] = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"))
    name_nl: Mapped[str] = mapped_column(String(100))
    name_en: Mapped[str] = mapped_column(String(100))
    time_of_day: Mapped[TimeOfDay] = mapped_column(Enum(TimeOfDay))
    # Comma-separated ISO weekdays (1 = Monday ... 7 = Sunday).
    weekdays: Mapped[str] = mapped_column(String(20), default="1,2,3,4,5,6,7")

    profile: Mapped[Profile] = relationship(back_populates="routines")
    steps: Mapped[list["RoutineStep"]] = relationship(
        back_populates="routine", cascade="all, delete-orphan", order_by="RoutineStep.position"
    )

    def runs_on(self, day: date) -> bool:
        return str(day.isoweekday()) in self.weekdays.split(",")


class RoutineStep(Base):
    __tablename__ = "routine_steps"

    id: Mapped[int] = mapped_column(primary_key=True)
    routine_id: Mapped[int] = mapped_column(ForeignKey("routines.id", ondelete="CASCADE"))
    position: Mapped[int] = mapped_column(default=0)
    label_nl: Mapped[str] = mapped_column(String(100))
    label_en: Mapped[str] = mapped_column(String(100))
    emoji: Mapped[str] = mapped_column(String(16), default="⭐")
    image_url: Mapped[str | None] = mapped_column(String(255), nullable=True)  # photo of *our* toothbrush
    audio_url: Mapped[str | None] = mapped_column(String(255), nullable=True)  # parent-recorded prompt
    points: Mapped[int] = mapped_column(default=1)

    routine: Mapped[Routine] = relationship(back_populates="steps")


class StepCompletion(Base):
    """A step ticked off on a given day. One per step per day: this makes awarding idempotent."""

    __tablename__ = "step_completions"
    __table_args__ = (UniqueConstraint("step_id", "day", name="uq_step_day"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    step_id: Mapped[int] = mapped_column(ForeignKey("routine_steps.id", ondelete="CASCADE"))
    profile_id: Mapped[int] = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"))
    day: Mapped[date] = mapped_column(Date)
    completed_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class PointsEntry(Base):
    """Append-only. Positive = earned, negative = spent or undone. Never update or delete rows."""

    __tablename__ = "points_ledger"

    id: Mapped[int] = mapped_column(primary_key=True)
    profile_id: Mapped[int] = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"))
    amount: Mapped[int] = mapped_column(Integer)
    reason: Mapped[str] = mapped_column(String(50))  # "step", "step_undo", "reward", "bonus"
    reference_id: Mapped[int | None] = mapped_column(nullable=True)  # step_id / reward_request_id
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class Reward(Base):
    __tablename__ = "rewards"

    id: Mapped[int] = mapped_column(primary_key=True)
    name_nl: Mapped[str] = mapped_column(String(100))
    name_en: Mapped[str] = mapped_column(String(100))
    emoji: Mapped[str] = mapped_column(String(16), default="🎁")
    image_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    cost: Mapped[int] = mapped_column()
    active: Mapped[bool] = mapped_column(default=True)


class RewardRequest(Base):
    __tablename__ = "reward_requests"

    id: Mapped[int] = mapped_column(primary_key=True)
    profile_id: Mapped[int] = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"))
    reward_id: Mapped[int] = mapped_column(ForeignKey("rewards.id", ondelete="CASCADE"))
    status: Mapped[RewardRequestStatus] = mapped_column(
        Enum(RewardRequestStatus), default=RewardRequestStatus.pending
    )
    requested_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    decided_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    reward: Mapped[Reward] = relationship()
    profile: Mapped[Profile] = relationship()


# --- Calendar -------------------------------------------------------------------

class CalendarAccount(Base):
    """A connected calendar service, e.g. one Apple ID on iCloud."""

    __tablename__ = "calendar_accounts"

    id: Mapped[int] = mapped_column(primary_key=True)
    provider: Mapped[str] = mapped_column(String(20))  # "icloud" (later: "google", "microsoft", "ics")
    server_url: Mapped[str] = mapped_column(String(255))
    username: Mapped[str] = mapped_column(String(255))
    password_encrypted: Mapped[str] = mapped_column(Text)  # see app/crypto.py; never sent to the browser
    last_sync_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_error: Mapped[str | None] = mapped_column(String(500), nullable=True)

    sources: Mapped[list["CalendarSource"]] = relationship(back_populates="account", cascade="all, delete-orphan")


class CalendarSource(Base):
    """One calendar inside an account, and how the planner shows it."""

    __tablename__ = "calendar_sources"
    __table_args__ = (UniqueConstraint("account_id", "remote_url", name="uq_source_url"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    account_id: Mapped[int] = mapped_column(ForeignKey("calendar_accounts.id", ondelete="CASCADE"))
    remote_url: Mapped[str] = mapped_column(String(500))
    name: Mapped[str] = mapped_column(String(100))
    # Whose calendar this is: its events get that person's colour. Empty = the whole family.
    profile_id: Mapped[int | None] = mapped_column(ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True)
    visible: Mapped[bool] = mapped_column(default=False)  # new calendars start hidden until a parent picks them
    # The shared family calendar: events created on the tablet are written here.
    is_family_target: Mapped[bool] = mapped_column(default=False)

    account: Mapped[CalendarAccount] = relationship(back_populates="sources")
    events: Mapped[list["Event"]] = relationship(back_populates="source", cascade="all, delete-orphan")


class Event(Base):
    """Local copy of a calendar event, refreshed by the sync job. The wall only reads this table.

    Timed events are stored in UTC (naive). All-day events store midnight of their first
    day and of the day after their last day, as in iCalendar.
    """

    __tablename__ = "events"
    __table_args__ = (UniqueConstraint("source_id", "uid", "recurrence_id", name="uq_event_occurrence"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    source_id: Mapped[int] = mapped_column(ForeignKey("calendar_sources.id", ondelete="CASCADE"))
    uid: Mapped[str] = mapped_column(String(255))
    recurrence_id: Mapped[str] = mapped_column(String(40), default="")  # "" for one-off events
    href: Mapped[str] = mapped_column(String(500))
    title: Mapped[str] = mapped_column(String(255))
    location: Mapped[str | None] = mapped_column(String(255), nullable=True)
    start: Mapped[datetime] = mapped_column(DateTime)
    end: Mapped[datetime] = mapped_column(DateTime)
    all_day: Mapped[bool] = mapped_column(default=False)
    recurring: Mapped[bool] = mapped_column(default=False)
    profile_ids: Mapped[str] = mapped_column(String(100), default="")  # comma-separated; "" = everyone

    source: Mapped[CalendarSource] = relationship(back_populates="events")
