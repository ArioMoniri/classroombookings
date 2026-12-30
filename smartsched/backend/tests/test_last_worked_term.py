"""L2519: a new browser opens on the term this person last planned."""

from __future__ import annotations

from tests import studio_support

bahar = studio_support.bahar


async def _last(c, headers) -> list[str]:  # type: ignore[no-untyped-def]
    r = await c.get("/api/v1/terms", headers=headers)
    assert r.status_code == 200, r.text
    return [t["code"] for t in r.json() if t["is_last_worked"]]


async def test_the_last_planned_term_is_per_person_and_opening_is_not_work(bahar):  # noqa: F811
    c, h = bahar.client, bahar.planner
    r = await c.post(
        "/api/v1/terms",
        json={"code": "2027-GUZ", "name": "2027 Güz", "start_date": "2027-09-20", "week_count": 14},
        headers=h,
    )
    assert r.status_code == 201, r.text
    later = r.json()["id"]
    assert await _last(c, h) == []
    # opening the Studio of a term creates its draft; only a change to it counts
    for tid in (bahar.term_id, later):
        assert (await c.get(f"/api/v1/terms/{tid}/studio", headers=h)).status_code == 200
    assert await _last(c, h) == []
    r = await c.put(f"/api/v1/terms/{later}/studio", json={"version": 1, "last_step": "rules"}, headers=h)
    assert r.status_code == 200, r.text
    assert await _last(c, h) == ["2027-GUZ"]
    r = await c.put(f"/api/v1/terms/{bahar.term_id}/studio", json={"version": 1, "last_step": "rules"}, headers=h)
    assert r.status_code == 200, r.text
    assert await _last(c, h) == ["2026-BAHAR"]
    assert await _last(c, bahar.admin) == []
