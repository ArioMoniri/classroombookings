"""Flow-loop round 2, lane BE, GitHub #34: a user with ``room.view`` (the Teacher role; "Salonları ve
rezervasyonlarını görme") reads a room's public details, the room list and the buildings; a role without it is
refused with 403, and the room writes keep ``RoomsEditor``. Real Bahar 2026 data (``tests/crbs_env``)."""

from __future__ import annotations

from tests.api_fixtures import login
from tests.crbs_env import env  # noqa: F401


async def test_34_room_view_reads_a_room_the_list_and_the_buildings(env):  # noqa: F811
    _, teacher = await env.user("okuyan.hoca@uni.edu.tr")  # TEACHER: room.view, no planning.view
    room_id = env.rooms["A105"]
    r = await env.client.get(f"/api/v1/rooms/{room_id}", headers=teacher)
    assert r.status_code == 200, r.text
    assert r.json()["display_name"] == "A 105" and r.json()["is_bookable"] is True
    assert (await env.client.get("/api/v1/rooms", headers=teacher)).status_code == 200
    assert (await env.client.get("/api/v1/buildings", headers=teacher)).status_code == 200
    # writes stay with the room administrators / planners
    r = await env.client.post("/api/v1/rooms", json={"code": "Z999", "capacity": 10}, headers=teacher)
    assert r.status_code == 403, r.text
    r = await env.client.put(f"/api/v1/rooms/{room_id}", json={"capacity": 1}, headers=teacher)
    assert r.status_code == 403, r.text


async def test_34_a_role_without_room_view_is_refused(env):  # noqa: F811
    r = await env.client.post("/api/v1/roles", json={"name": "Sadece hesap", "permissions": []}, headers=env.admin)
    assert r.status_code == 201, r.text
    rid = r.json()["id"]
    r = await env.client.post(
        "/api/v1/users",
        json={"email": "izinsiz@uni.edu.tr", "role_id": rid, "password": "parola-1234"},
        headers=env.admin,
    )
    assert r.status_code == 201, r.text
    bare = await login(env.client, "izinsiz@uni.edu.tr", "parola-1234")
    r = await env.client.get(f"/api/v1/rooms/{env.rooms['A105']}", headers=bare)
    assert r.status_code == 403, r.text
    d = r.json()["detail"]
    assert "room.view" in d["permissions"] and "message_tr" in d
