"""Security helpers: password hashing (argon2), JWT tokens (PyJWT), Fernet encryption for secret settings."""

from __future__ import annotations

import base64
import hashlib
import re
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from cryptography.fernet import Fernet, InvalidToken

from app.core.config import get_settings

_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


#: hashes carried over from a CRBS database (``password_hash()`` bcrypt, and the 2018 ``sha1:`` upgrade format)
LEGACY_PREFIXES = ("$2y$", "$2a$", "$2b$", "sha1:")


def _bcrypt_verify(password: str, hashed: str) -> bool:
    import bcrypt

    h = hashed.encode("ascii", errors="ignore")
    if h.startswith(b"$2y$"):  # PHP's bcrypt marker; the same algorithm as $2b$
        h = b"$2b$" + h[4:]
    try:
        return bool(bcrypt.checkpw(password.encode("utf-8")[:72], h))  # PHP uses the first 72 bytes too
    except ValueError:  # malformed hash
        return False


def verify_password(password: str, password_hash: str) -> bool:
    """argon2 (SmartSched), or a legacy CRBS hash exactly as ``Auth_local::verify`` checks it: ``$2y$`` bcrypt
    of the password, or ``sha1:`` + bcrypt of ``sha1(password)`` (hex). Callers rehash legacy hashes to
    argon2 after a successful check (:func:`password_needs_rehash`)."""
    if not password_hash:
        return False
    if password_hash.startswith("sha1:"):
        return _bcrypt_verify(hashlib.sha1(password.encode("utf-8")).hexdigest(), password_hash[5:])
    if password_hash.startswith(LEGACY_PREFIXES):
        return _bcrypt_verify(password, password_hash)
    try:
        return _hasher.verify(password_hash, password)
    except VerifyMismatchError:
        return False
    except Exception:  # malformed hash
        return False


def password_needs_rehash(password_hash: str) -> bool:
    if password_hash.startswith(LEGACY_PREFIXES):
        return True
    try:
        return _hasher.check_needs_rehash(password_hash)
    except Exception:
        return False


def _fernet(secret: str | None = None) -> Fernet:
    secret = secret or get_settings().app_secret
    key = base64.urlsafe_b64encode(hashlib.sha256(secret.encode("utf-8")).digest())
    return Fernet(key)


def encrypt_secret(plain: str, secret: str | None = None) -> str:
    return _fernet(secret).encrypt(plain.encode("utf-8")).decode("ascii")


def decrypt_secret(token: str, secret: str | None = None) -> str:
    try:
        return _fernet(secret).decrypt(token.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError) as exc:
        raise ValueError("cannot decrypt secret (APP_SECRET changed?)") from exc


def mask_secret(plain: str | None) -> str | None:
    if not plain:
        return None
    if len(plain) <= 8:
        return "*" * len(plain)
    return f"{plain[:4]}{'*' * 8}{plain[-4:]}"


def create_access_token(subject: str, extra: dict[str, Any] | None = None, expires_minutes: float | None = None) -> str:
    settings = get_settings()
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": subject,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=expires_minutes or settings.jwt_expire_minutes)).timestamp()),
    }
    if extra:
        payload.update(extra)
    return jwt.encode(payload, settings.signing_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    return jwt.decode(token, settings.signing_key, algorithms=[settings.jwt_algorithm])


#: JWT claim holding ``users.token_version`` at sign-in (parity B-AUTH-11)
TOKEN_VERSION_CLAIM = "tv"


SESSIONS_EPOCH_CLAIM = "se"


def sso_session_minutes() -> int:
    """How long a session that began at the identity provider lasts (``SSO_SESSION_MINUTES``; 0 = the usual time)."""
    settings = get_settings()
    return min(settings.sso_session_minutes or settings.jwt_expire_minutes, settings.jwt_expire_minutes)


def user_token(user: Any, expires_minutes: float | None = None, issued_at: int | None = None) -> str:
    """Access token for a signed-in user: ``uid``, the coarse ``role`` code and the current token version."""
    import secrets

    return create_access_token(
        user.email or user.username or str(user.id),
        {
            "uid": user.id,
            "role": user.role,
            TOKEN_VERSION_CLAIM: int(user.token_version or 0),
            # AU-15: the session id of the server-side session list (app/services/sessions.py)
            "jti": secrets.token_urlsafe(18),
            # FIX-A F-AUB-1: the user's sessions epoch at issue; a token first seen after a later revocation
            # ("Diğer cihazlardan çıkış yap") is refused, so issued-but-unused tokens end too
            SESSIONS_EPOCH_CLAIM: int(getattr(user, "sessions_epoch", 0) or 0),
            **({"iat": issued_at} if issued_at is not None else {}),
        },
        expires_minutes,
    )


def continued_token(user: Any, payload: dict[str, Any], *, proven: bool) -> tuple[str, int]:
    """``(token, seconds left)`` for the device whose token held ``payload``, after :func:`revoke_tokens` ended every
    token of the user (a password change, #298). It ends when the old one would have: no session gets longer without a
    new sign-in. ``proven``: the person has just typed the current password, which counts as signing in (``iat``); else
    the old ``iat`` stays, so a protected change still asks for the password."""
    now = int(datetime.now(UTC).timestamp())
    left = max(1, int(payload["exp"]) - now)
    token = user_token(user, expires_minutes=left / 60, issued_at=None if proven else int(payload.get("iat") or 0))
    return token, left


def token_is_current(payload: dict[str, Any], user: Any) -> bool:
    """False once the user's token version moved past the token's (sign-out, password change, ...). Tokens issued
    before the claim existed count as version 0: valid until the first revocation, never after it."""
    claim = payload.get(TOKEN_VERSION_CLAIM, 0)
    if isinstance(claim, bool) or not isinstance(claim, int):
        return False
    return claim == int(user.token_version or 0)


def revoke_tokens(user: Any) -> None:
    """Sign ``user`` out everywhere: every access token issued so far answers 401 (CRBS ``Logout`` destroys the
    session; a JWT cannot be destroyed, so its version is outdated instead). The caller commits."""
    user.token_version = int(user.token_version or 0) + 1


_KEY_RX = re.compile(r"sk-ant-[A-Za-z0-9_\-]{4,}")


def redact_keys(text: str) -> str:
    """Remove anything that looks like an Anthropic API key from ``text`` (logs, error messages)."""
    return _KEY_RX.sub("sk-ant-***", text)


def validate_api_key(value: str) -> str:
    """A pasted API key: surrounding whitespace dropped; control characters, inner whitespace and absurd
    lengths are refused (they ended up in HTTP headers and error texts; review MINOR 3)."""
    key = (value or "").strip()
    if not key:
        return key
    if any(ord(ch) < 33 or ord(ch) == 127 for ch in key):
        raise ValueError("the API key contains spaces or control characters; paste it again")
    if not 20 <= len(key) <= 300:
        raise ValueError("the API key length is not plausible (20..300 characters)")
    return key


def key_fingerprint(key: str) -> str:
    return hashlib.sha256(("key-fp:" + key).encode("utf-8")).hexdigest()[:16]
