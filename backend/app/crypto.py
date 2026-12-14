"""Encryption for secrets we must store, like a calendar app-specific password.

The key is derived from the app's SECRET_KEY, so the database file on its own is
not enough to read the passwords.
"""
import base64
import hashlib

from cryptography.fernet import Fernet

from app.config import SECRET_KEY

_fernet = Fernet(base64.urlsafe_b64encode(hashlib.sha256(f"{SECRET_KEY}:secrets".encode()).digest()))


def encrypt(plaintext: str) -> str:
    return _fernet.encrypt(plaintext.encode()).decode()


def decrypt(token: str) -> str:
    return _fernet.decrypt(token.encode()).decode()
