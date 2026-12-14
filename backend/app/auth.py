"""Parent authentication: a PIN per parent, exchanged for a signed session cookie.

The wall tablet is open for kid actions (ticking steps, asking for a reward).
Anything that changes setup or spends points needs a parent session.
"""
import hashlib
import hmac
import secrets

from fastapi import Cookie, Depends, HTTPException, Response
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from sqlalchemy.orm import Session

from app.config import SECRET_KEY, SESSION_MAX_AGE_SECONDS
from app.db import get_db
from app.models import Profile, Role

COOKIE_NAME = "planner_session"
_serializer = URLSafeTimedSerializer(SECRET_KEY, salt="parent-session")
_PBKDF2_ITERATIONS = 200_000


def hash_pin(pin: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), _PBKDF2_ITERATIONS).hex()
    return f"{salt}${digest}"


def verify_pin(pin: str, stored: str) -> bool:
    salt, digest = stored.split("$", 1)
    candidate = hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), _PBKDF2_ITERATIONS).hex()
    return hmac.compare_digest(candidate, digest)


def set_session(response: Response, profile_id: int) -> None:
    response.set_cookie(
        COOKIE_NAME,
        _serializer.dumps({"profile_id": profile_id}),
        max_age=SESSION_MAX_AGE_SECONDS,
        httponly=True,
        samesite="lax",
    )


def clear_session(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME)


def current_parent(
    planner_session: str | None = Cookie(default=None), db: Session = Depends(get_db)
) -> Profile | None:
    if not planner_session:
        return None
    try:
        data = _serializer.loads(planner_session, max_age=SESSION_MAX_AGE_SECONDS)
    except (BadSignature, SignatureExpired):
        return None
    profile = db.get(Profile, data.get("profile_id"))
    if profile is None or profile.role != Role.parent:
        return None
    return profile


def require_parent(parent: Profile | None = Depends(current_parent)) -> Profile:
    if parent is None:
        raise HTTPException(status_code=401, detail="parent_login_required")
    return parent
