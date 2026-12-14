"""Runtime settings, read from environment variables."""
import os
import secrets
from pathlib import Path

DATA_DIR = Path(os.environ.get("PLANNER_DATA_DIR", Path(__file__).resolve().parent.parent / "data"))
UPLOAD_DIR = DATA_DIR / "uploads"
DATABASE_URL = os.environ.get("PLANNER_DATABASE_URL", f"sqlite:///{DATA_DIR / 'planner.db'}")
STATIC_DIR = Path(os.environ.get("PLANNER_STATIC_DIR", Path(__file__).resolve().parent / "static"))


def _load_secret_key() -> str:
    """Use PLANNER_SECRET_KEY if set, otherwise persist a generated key in the data dir."""
    if key := os.environ.get("PLANNER_SECRET_KEY"):
        return key
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    key_file = DATA_DIR / "secret.key"
    if not key_file.exists():
        key_file.write_text(secrets.token_urlsafe(32))
    return key_file.read_text().strip()


SECRET_KEY = _load_secret_key()
SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 90  # "remember me": parents stay logged in on their phone for 90 days
SHORT_SESSION_SECONDS = 10 * 60  # without "remember me" (the wall tablet): back to kid mode after 10 minutes

# The house clock: decides what "today" is and the time zone of events created on the tablet.
TIMEZONE = os.environ.get("PLANNER_TIMEZONE", os.environ.get("TZ", "Europe/Amsterdam"))
CALENDAR_SYNC_INTERVAL_SECONDS = int(os.environ.get("PLANNER_CALENDAR_SYNC_SECONDS", 300))
CALENDAR_SYNC_DAYS_BACK = 7
CALENDAR_SYNC_DAYS_AHEAD = 60
