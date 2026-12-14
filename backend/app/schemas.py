from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models import AgeMode, RewardRequestStatus, Role, TimeOfDay

HEX_COLOR = r"^#[0-9A-Fa-f]{6}$"


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- Profiles -------------------------------------------------------------

class ProfileIn(BaseModel):
    name: str = Field(min_length=1, max_length=50)
    role: Role
    color: str = Field(pattern=HEX_COLOR)
    avatar_emoji: str = "🙂"
    avatar_url: str | None = None
    age_mode: AgeMode = AgeMode.reader
    hidden: bool = False
    sort_order: int = 0
    pin: str | None = Field(default=None, pattern=r"^\d{4,8}$")  # parents only


class ProfileOut(ORM):
    id: int
    name: str
    role: Role
    color: str
    avatar_emoji: str
    avatar_url: str | None
    age_mode: AgeMode
    hidden: bool
    sort_order: int
    has_pin: bool
    points: int


# --- Routines ---------------------------------------------------------------

class StepIn(BaseModel):
    label_nl: str = Field(min_length=1, max_length=100)
    label_en: str = Field(min_length=1, max_length=100)
    emoji: str = "⭐"
    image_url: str | None = None
    audio_url: str | None = None
    points: int = Field(default=1, ge=0, le=100)


class StepOut(ORM):
    id: int
    position: int
    label_nl: str
    label_en: str
    emoji: str
    image_url: str | None
    audio_url: str | None
    points: int


class StepTodayOut(StepOut):
    done: bool


class RoutineIn(BaseModel):
    profile_id: int
    name_nl: str = Field(min_length=1, max_length=100)
    name_en: str = Field(min_length=1, max_length=100)
    time_of_day: TimeOfDay
    weekdays: list[int] = Field(default=[1, 2, 3, 4, 5, 6, 7])
    steps: list[StepIn] = []


class RoutineOut(ORM):
    id: int
    profile_id: int
    name_nl: str
    name_en: str
    time_of_day: TimeOfDay
    weekdays: list[int]
    steps: list[StepOut]


class RoutineTodayOut(BaseModel):
    id: int
    profile_id: int
    name_nl: str
    name_en: str
    time_of_day: TimeOfDay
    steps: list[StepTodayOut]
    done: bool


class StepToggleOut(BaseModel):
    step_id: int
    done: bool
    points: int  # new balance
    routine_done: bool


# --- Rewards ----------------------------------------------------------------

class RewardIn(BaseModel):
    name_nl: str = Field(min_length=1, max_length=100)
    name_en: str = Field(min_length=1, max_length=100)
    emoji: str = "🎁"
    image_url: str | None = None
    cost: int = Field(ge=1, le=10_000)
    active: bool = True


class RewardOut(ORM):
    id: int
    name_nl: str
    name_en: str
    emoji: str
    image_url: str | None
    cost: int
    active: bool


class RewardRequestIn(BaseModel):
    profile_id: int
    reward_id: int


class RewardRequestOut(ORM):
    id: int
    profile_id: int
    reward_id: int
    status: RewardRequestStatus
    requested_at: datetime
    decided_at: datetime | None
    reward: RewardOut


# --- Auth -------------------------------------------------------------------

class LoginIn(BaseModel):
    profile_id: int
    pin: str
    remember: bool = False  # True on a parent's own phone; False on the shared wall tablet


class MeOut(BaseModel):
    parent: ProfileOut | None
    needs_setup: bool  # true when no parent with a PIN exists yet


# --- Calendar ---------------------------------------------------------------

class CalendarAccountIn(BaseModel):
    provider: str = Field(default="icloud", pattern=r"^icloud$")
    username: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=255)  # app-specific password
    server_url: str | None = None  # defaults to iCloud; set for other CalDAV servers


class CalendarSourceOut(ORM):
    id: int
    account_id: int
    name: str
    profile_id: int | None
    visible: bool
    is_family_target: bool


class CalendarAccountOut(ORM):
    """Deliberately has no password field: the password never leaves the server."""

    id: int
    provider: str
    username: str
    server_url: str
    last_sync_at: datetime | None
    last_error: str | None
    sources: list[CalendarSourceOut]


class CalendarSourceUpdate(BaseModel):
    profile_id: int | None
    visible: bool
    is_family_target: bool


class EventIn(BaseModel):
    """Times are house time. Timed: "2026-12-15T10:00". All-day: "2026-12-15", end = last day (inclusive)."""

    title: str = Field(min_length=1, max_length=255)
    location: str | None = Field(default=None, max_length=255)
    all_day: bool = False
    start: str
    end: str
    profile_ids: list[int] = []  # empty = the whole family


class EventOut(BaseModel):
    """Timed events: ISO datetimes in UTC ("...Z"). All-day: dates, end = last day (inclusive)."""

    id: int
    source_id: int
    title: str
    location: str | None
    start: str
    end: str
    all_day: bool
    recurring: bool
    profile_ids: list[int]
    editable: bool
