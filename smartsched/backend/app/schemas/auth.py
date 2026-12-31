from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field, model_validator

from app.schemas.common import ORMModel


class LoginIn(BaseModel):
    """``email`` (historic field; a username typed into it works too) or ``username`` + password."""

    email: str | None = None
    username: str | None = None
    password: str

    @model_validator(mode="after")
    def _identifier(self) -> LoginIn:
        if not (self.email or "").strip() and not (self.username or "").strip():
            raise ValueError("email or username is required")
        return self

    @property
    def identifier(self) -> str:
        return (self.username or self.email or "").strip()


class TokenOut(BaseModel):
    """The sign-in answer. AU-B: when a second factor is needed ``access_token`` is ``None`` and ``mfa_required`` /
    ``challenge_token`` / ``mfa_methods`` say how to go on (``POST /auth/mfa/verify``); when the policy requires
    enrolment first, ``mfa_setup_required`` (with ``challenge_token`` once the grace period is over)."""

    access_token: str | None
    token_type: str = "bearer"
    expires_in: int
    password_change_required: bool = False
    mfa_required: bool = False
    mfa_methods: list[str] | None = None
    challenge_token: str | None = None
    challenge_expires_in: int | None = None
    mfa_setup_required: bool = False
    mfa_setup_methods: list[str] | None = None
    mfa_grace_until: datetime | None = None


class UserOut(ORMModel):
    id: int
    email: str | None = None
    full_name: str | None = None
    role: str
    is_active: bool
    username: str | None = None
    role_id: int | None = None
    department_id: int | None = None
    force_password_reset: bool = False
    auth_source: str = "local"
    permissions: list[str] = Field(default_factory=list)
    #: ``GET /auth/me``: seconds until this session ends, so the page can warn before it does (#303)
    session_ends_in: int | None = None


class ChangePasswordIn(BaseModel):
    current_password: str | None = None
    new_password: str = Field(min_length=8, max_length=256)


class ResetRequestIn(BaseModel):
    email: str


class ResetConfirmIn(BaseModel):
    # the code length is checked in the handler (T-R2-06): a short code is the same coded 400 as a wrong one
    token: str = Field(max_length=1024)
    password: str = Field(min_length=8, max_length=256)


#: appearance choices stored on the account (#54); null means "system" and is what a fresh account has
THEMES = ("system", "light", "dark")


class ProfileIn(BaseModel):
    email: str | None = None
    firstname: str | None = Field(default=None, max_length=255)
    lastname: str | None = Field(default=None, max_length=255)
    displayname: str | None = Field(default=None, max_length=255)
    ext: str | None = Field(default=None, max_length=32)
    language: str | None = Field(default=None, max_length=32)
    #: ``system`` | ``light`` | ``dark`` | null; checked in the handler so the refusal carries TR / EN text
    theme: str | None = Field(default=None, max_length=16)


class ProfileOut(BaseModel):
    id: int
    email: str | None = None
    username: str | None = None
    firstname: str | None = None
    lastname: str | None = None
    displayname: str | None = None
    ext: str | None = None
    language: str | None = None
    theme: str | None = None
    department_id: int | None = None
    role: str
    role_name: str | None = None
