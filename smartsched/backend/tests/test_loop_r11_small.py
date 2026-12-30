"""Flow loop round 11, small findings: the block of a room (#288), the role on the invitation page (#294) and the
notification switches a person really gets (#295)."""

from __future__ import annotations

from app.core import db as dbmod
from app.models import Building
from app.services import notify_dispatch as nd
from sqlalchemy import select

from tests.test_au_b_admin import API
from tests.test_crbs_fixes_org import env  # noqa: F401


async def test_a_room_filed_into_a_group_has_one_block(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c, h = env.client, env.admin
    gid = (await c.post(f"{API}/room-admin/groups", json={"name": "A Blok"}, headers=h)).json()["id"]
    # the group decides the block: no question about a block Z, and none is made
    r = await c.post(f"{API}/rooms", json={"code": "Z 999", "capacity": 40, "room_group_id": gid}, headers=h)
    assert r.status_code == 201, r.text
    rid = r.json()["id"]
    assert r.json()["building_code"] == "A"
    r = await c.put(f"{API}/room-admin/rooms/{rid}", json={"room_group_id": gid}, headers=h)
    assert r.json()["building_code"] == "A"
    async with dbmod.get_session_factory()() as s:
        assert "Z" not in list((await s.execute(select(Building.code))).scalars())
    # the list, the room page and the filter name the same block as the administrator's list
    assert (await c.get(f"{API}/rooms/{rid}", headers=h)).json()["building_code"] == "A"
    assert [x["id"] for x in (await c.get(f"{API}/rooms?building=A", headers=h)).json() if x["id"] == rid] == [rid]
    assert rid not in [x["id"] for x in (await c.get(f"{API}/rooms?building=Z", headers=h)).json()]


async def test_the_invitation_page_gets_the_role_in_both_languages(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c, h = env.client, env.admin
    body = {"email": "davetli@uni.edu.tr", "provider": "local", "role": "TEACHER"}
    link = (await c.post(f"{API}/auth/sso/admin/invites", json=body, headers=h)).json()["link"]
    out = (await c.get(f"{API}/auth/sso/invites/{link.split('invite=')[1]}")).json()
    assert out["role_label"] == {"tr": "Öğretim elemanı", "en": "Teacher"}


async def test_only_administrators_get_the_administrators_switches(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c = env.client
    _, teacher = await env.user("hoca@uni.edu.tr")
    admin_only = {"ops.alert", "integration.error", "integration.secret_expiring"}
    url = f"{API}/me/notification-preferences"
    seen = {e["event"] for e in (await c.get(url, headers=teacher)).json()["events"]}
    assert not seen & admin_only and seen == set(nd.EVENTS) - admin_only
    assert {e["event"] for e in (await c.get(url, headers=env.admin)).json()["events"]} == set(nd.EVENTS)


def test_a_missing_channel_field_has_a_word_for_people() -> None:
    from app.api.v1.integrations import MISSING_EN, MISSING_TR
    from app.services.channels import config

    names = {"enabled", "provider"}
    for kind in config.KINDS:
        names |= set(config.ChannelConfig(kind=kind).credential_gaps())
    for provider, needs in config.SMS_PROVIDERS.items():
        names |= set(needs) | set(config.ChannelConfig(kind="sms", options={"provider": provider}).credential_gaps())
    assert {"bot_token", "webhook_secret", "bot_username"} <= names  # the finding (#290)
    assert names <= set(MISSING_TR) and names <= set(MISSING_EN)


async def test_the_starter_catalogue_says_what_it_would_add(env) -> None:  # type: ignore[no-untyped-def]  # noqa: F811
    c, h = env.client, env.admin
    url = f"{API}/room-admin/features/template"
    names = (await c.get(url, headers=h)).json()
    assert "Projeksiyon" in names and len(names) > 5
    assert [f["name"] for f in (await c.post(url, headers=h)).json()] == names
    assert (await c.get(url, headers=h)).json() == []
