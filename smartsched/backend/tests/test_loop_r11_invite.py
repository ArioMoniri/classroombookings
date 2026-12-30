"""Flow loop round 11 (#283, #287): a mail whose only purpose is a link is not sent while the panel has no public address."""

from __future__ import annotations

from app.core import db as dbmod
from app.core.config import get_settings
from app.models import NotificationOutbox, PasswordResetToken
from app.services.mail import unsent_count
from sqlalchemy import select

from tests.test_au_b_admin import API
from tests.test_crbs_users import FakeSMTP
from tests.test_w3b_idp_fakes import idp  # noqa: F401
from tests.test_w3b_idp_invites import INV, _all, _smtp


async def _address(idp, url: str, monkeypatch) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    monkeypatch.setattr(get_settings(), "public_url", "")
    r = await idp.client.put(f"{API}/calendar/admin/settings", json={"public_url": url}, headers=idp.admin)
    assert r.status_code == 200, r.text


async def test_without_an_address_no_invitation_leaves_and_the_link_can_be_copied(idp, monkeypatch) -> None:  # noqa: F811
    await _smtp(idp, monkeypatch)
    await _address(idp, "", monkeypatch)
    r = await idp.client.get(f"{API}/auth/sso/admin/invite-mail", headers=idp.admin)
    assert r.json() == {"configured": True, "public_url": False}
    r = await idp.client.post(
        INV, json={"email": "davetli@uni.edu.tr", "provider": "local", "send_email": True}, headers=idp.admin
    )
    assert r.status_code == 201, r.text
    out = r.json()
    assert out["email_status"] == "NO_LINK" and "/login?invite=" in out["link"]
    assert FakeSMTP.sent == [] and await _all(NotificationOutbox, NotificationOutbox.kind == "invitation") == []
    r = await idp.client.post(f"{INV}/{out['id']}/resend", headers=idp.admin)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "no_public_url", r.text
    assert "adres" in r.json()["detail"]["tr"]
    r = await idp.client.post(
        f"{INV}/bulk",
        json={"csv": "E-posta\nbir@uni.edu.tr\n", "provider": "local", "send_email": True},
        headers=idp.admin,
    )
    assert r.json()["created"][0]["email_status"] == "NO_LINK" and FakeSMTP.sent == []
    # with the address the same invitation goes out, with its link
    await _address(idp, "https://ders.kurum.example", monkeypatch)
    r = await idp.client.post(f"{INV}/{out['id']}/resend", headers=idp.admin)
    assert r.status_code == 200 and r.json()["sent"] is True
    assert "https://ders.kurum.example/login?invite=" in FakeSMTP.sent[0].get_body(("plain",)).get_content()


async def test_without_an_address_no_reset_link_is_made(idp, monkeypatch) -> None:  # noqa: F811
    await _smtp(idp, monkeypatch)
    r = await idp.client.post(
        f"{API}/users",
        json={"email": "yerel@uni.edu.tr", "password": "kirmizi-elma-agaci", "role": "TEACHER"},
        headers=idp.admin,
    )
    assert r.status_code == 201, r.text
    await _address(idp, "", monkeypatch)
    r = await idp.client.post(f"{API}/admin/users/{r.json()['id']}/password-reset-link", json={}, headers=idp.admin)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "no_public_url", r.text
    assert FakeSMTP.sent == [] and await _all(PasswordResetToken) == []


async def test_an_invitation_that_waited_for_smtp_is_never_queued_without_its_link(idp) -> None:  # noqa: F811
    """The outbox keeps no link, so a waiting invitation could only go out as an empty mail."""
    r = await idp.client.post(INV, json={"email": "bekleyen@uni.edu.tr", "send_email": True}, headers=idp.admin)
    assert r.json()["email_status"] == "UNSENT"
    async with dbmod.get_session_factory()() as s:
        assert (
            (await s.execute(select(NotificationOutbox).where(NotificationOutbox.kind == "invitation"))).scalars().all()
        )
        assert await unsent_count(s) == 0


async def test_a_pending_password_invite_is_found_among_the_local_accounts(idp) -> None:  # noqa: F811
    """#287: the list said "Microsoft · davet" for it."""
    for email, provider in (("parolali@uni.edu.tr", "local"), ("microsoftlu@uni.edu.tr", "entra")):
        r = await idp.client.post(INV, json={"email": email, "provider": provider}, headers=idp.admin)
        assert r.status_code == 201, r.text
    found = {}
    for method in ("local", "sso"):
        r = await idp.client.get(f"{API}/users/search", params={"identity": method}, headers=idp.admin)
        found[method] = {u["email"] for u in r.json()["items"]}
    assert "parolali@uni.edu.tr" in found["local"] and "parolali@uni.edu.tr" not in found["sso"]
    assert "microsoftlu@uni.edu.tr" in found["sso"] and "microsoftlu@uni.edu.tr" not in found["local"]
