"""#286 (KVKK): the samples of the mail templates name nobody, and a test mail opens this panel."""

from __future__ import annotations

import pytest
from app import emails
from app.emails import KINDS, sample_context
from app.emails.samples import BASE, PEOPLE

#: context keys that hold a person
PERSON_KEYS = ("name", "actor", "who", "inviter")


@pytest.mark.parametrize("locale", ("tr", "en"))
@pytest.mark.parametrize("kind", sorted(KINDS))
def test_a_sample_names_nobody(kind: str, locale: str) -> None:
    ctx = sample_context(kind, locale)
    allowed = set(PEOPLE[locale].values())
    for key in PERSON_KEYS:
        assert key not in ctx or ctx[key] in allowed, f"{kind}.{key} must be one of {sorted(allowed)}"
    assert "{user}" not in str(ctx) and "{admin}" not in str(ctx) and "{approver}" not in str(ctx)


def test_the_button_of_a_test_mail_opens_this_panel() -> None:
    ctx = sample_context("approval_approved", "tr", "https://ders.kurum.example/")
    assert ctx["cta_url"] == "https://ders.kurum.example/bookings/mine?request=7"
    assert BASE not in emails.render("approval_approved", "tr", **ctx).html
