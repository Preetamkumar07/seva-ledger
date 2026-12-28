"""Password hashing, JWT token lifecycle, and role-based access control utilities."""

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import os
import jwt
from jwt import InvalidTokenError

from app.core.config import get_settings


ROLE_NGO_ADMIN = "NGO_ADMIN"
ROLE_INVENTORY_MANAGER = "INVENTORY_MANAGER"
ROLE_VOLUNTEER = "VOLUNTEER"
ROLE_PUBLIC_DONOR = "PUBLIC_DONOR"

ALL_ROLES = [
    ROLE_NGO_ADMIN,
    ROLE_INVENTORY_MANAGER,
    ROLE_VOLUNTEER,
    ROLE_PUBLIC_DONOR,
]

ADMIN_ROLES = {ROLE_NGO_ADMIN}
INVENTORY_ROLES = {ROLE_NGO_ADMIN, ROLE_INVENTORY_MANAGER}

_PBKDF2_ITERATIONS = 310_000


def hash_password(password: str) -> str:
    """Hash a plaintext password using PBKDF2-HMAC-SHA256 with a random 16-byte salt."""
    salt = os.urandom(16).hex()
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), _PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${_PBKDF2_ITERATIONS}${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored PBKDF2-HMAC-SHA256 hash."""
    try:
        scheme, iter_str, salt, digest_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), iterations)
        return hmac.compare_digest(dk.hex(), digest_hex)
    except (ValueError, TypeError):
        return False


def create_access_token(subject: str, role: str, user_id: int, expires_minutes: int | None = None) -> str:
    """Mint a signed HS256 JWT containing user identity, role, and UTC expiration."""
    settings = get_settings()
    expire_delta = timedelta(minutes=expires_minutes or settings.jwt_access_token_expire_minutes)
    now = datetime.now(timezone.utc)
    payload = {
        "sub": subject,
        "uid": user_id,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int((now + expire_delta).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict | None:
    """Validate and decode a JWT; returns payload dict or None if invalid/expired."""
    settings = get_settings()
    try:
        return jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
    except InvalidTokenError:
        return None
