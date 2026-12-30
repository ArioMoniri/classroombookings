"""An administrator's "Daha sonra" on the privacy notice is kept on the server (ROADMAP "Persist the admins' ...")."""

from __future__ import annotations

from datetime import timedelta

from app.models.base import utcnow
from app.services import kvkk

from tests.crbs_env import env as crbs  # noqa: F401
from tests.test_wave2_kvkk import _notice

ME = "/api/v1/me/privacy"


async def test_later_is_kept_for_a_day_on_every_device_for_administrators_only(crbs, monkeypatch):  # noqa: F811
    v1 = await _notice(crbs, "tr", "Aydınlatma Metni", "Kişisel verileriniz KVKK kapsamında işlenir.")
    _, teacher = await crbs.user("ayse@uni.edu.tr")
    assert (await crbs.client.post(f"{ME}/later", json={"notice_id": v1["id"]}, headers=teacher)).status_code == 403
    assert (await crbs.client.post(f"{ME}/later", json={"notice_id": 99999}, headers=crbs.admin)).status_code == 404

    async def mine() -> tuple[bool, bool]:
        r = (await crbs.client.get(ME, headers=crbs.admin)).json()
        return r["needs_ack"], r["postponed"]

    assert await mine() == (True, False)
    for _ in range(2):  # pressed on two devices
        r = await crbs.client.post(f"{ME}/later", json={"notice_id": v1["id"]}, headers=crbs.admin)
        assert r.status_code == 200, r.text
    assert await mine() == (True, True)  # still not acknowledged, only not asked
    later = utcnow() + timedelta(days=1, minutes=1)
    with monkeypatch.context() as m:
        m.setattr(kvkk, "utcnow", lambda: later)
        assert await mine() == (True, False)
    await _notice(crbs, "tr", "Aydınlatma Metni (2)", "Güncellendi.")
    assert await mine() == (True, False)  # a new version asks again at once
