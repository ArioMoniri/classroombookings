"""``WEBHOOK_ALLOWED_HOSTS``: the operator may allow automation services inside the server's network (ROADMAP
"Operator-level webhook allowlist"). Empty by default; cloud metadata stays refused whatever it says."""

from __future__ import annotations

import asyncio

import httpx
import pytest
from app.core.config import Settings, get_settings
from app.services import webhooks
from app.services.channels import transport
from app.workers import integrations as worker

from tests.crbs_env import env  # noqa: F401
from tests.test_webhooks_ssrf import _dns, _post, receiver  # noqa: F401

INSIDE = "http://activepieces/api/v1/webhooks/akis-1"


@pytest.fixture
def allow(monkeypatch):
    return lambda text: monkeypatch.setattr(get_settings(), "webhook_allowed_hosts", text)


def test_nothing_is_allowed_by_default_and_entries_are_exact(allow):
    assert Settings.model_fields["webhook_allowed_hosts"].default == ""
    assert webhooks.allowed_targets() == frozenset()
    allow(" Activepieces.,\u00a0n8n:5678  10.0.0.7:8080 [fd12::5]:80")
    assert webhooks.allowed_targets() == {
        ("activepieces", 80),
        ("activepieces", 443),
        ("n8n", 5678),
        ("10.0.0.7", 8080),
        ("fd12::5", 80),
    }
    allow("*, *.uni.edu.tr, http://n8n/x, n8n:abc, :80")  # no wildcards, addresses only
    assert webhooks.allowed_targets() == frozenset()


async def test_an_allowed_service_inside_the_network_gets_its_deliveries(env, receiver, monkeypatch, allow):  # noqa: F811
    _dns(monkeypatch, "172.18.0.9")
    assert (await _post(env, INSIDE)).status_code == 422
    allow("activepieces, n8n:5678")
    r = await _post(env, INSIDE)
    assert r.status_code == 201, r.text
    for refused in ("http://activepieces:8000/x", "http://n8n/x", "http://postgres/x", "http://172.18.0.9/x"):
        assert (await _post(env, refused)).status_code == 422, refused  # another port, another host, its address
    hook = r.json()["id"]
    await env.client.post(f"/api/v1/webhooks/{hook}/test", headers=env.admin)
    await worker.wait_idle()
    assert len(receiver.received) == 1
    allow("")  # taken off the list again: saved rows stop too
    await env.client.post(f"/api/v1/webhooks/{hook}/test", headers=env.admin)
    await worker.wait_idle()
    ds = (await env.client.get(f"/api/v1/webhooks/{hook}/deliveries", headers=env.admin)).json()
    assert ds[0]["status"] == "FAILED" and "blocked address" in ds[0]["last_error"] and len(receiver.received) == 1


METADATA = ("169.254.169.254", "100.100.100.200", "168.63.129.16", "fd00:ec2::254", "::ffff:169.254.169.254", "0.0.0.0")


@pytest.mark.parametrize("ip", METADATA)
async def test_metadata_is_refused_for_a_listed_host_too(monkeypatch, allow, ip):
    literal = f"[{ip}]" if ":" in ip else ip
    allow(f"activepieces, {literal}, metadata.google.internal, metadata")
    listed = webhooks.allowed_targets()
    with pytest.raises(ValueError, match="blocked address"):
        webhooks.validate_url(f"http://{literal}/latest/meta-data", listed)
    with pytest.raises(ValueError, match="blocked address"):
        webhooks.validate_url("http://metadata.google.internal/computeMetadata/v1", listed)
    _dns(monkeypatch, ip)  # the listed name is pointed there
    with pytest.raises(ValueError, match="blocked address"):
        await webhooks.check_resolved(INSIDE, listed)
    async with webhooks.http_client() as client:
        with pytest.raises(httpx.ConnectError):
            await client.post(INSIDE, content=b"{}")


async def test_the_list_is_for_webhooks_only(monkeypatch, allow):
    """People's own notification addresses never reach the listed services; the connect itself follows the list."""
    hits: list[bytes] = []

    async def handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        hits.append(await reader.read(100))
        writer.write(b"HTTP/1.1 200 OK\r\ncontent-length: 0\r\n\r\n")
        await writer.drain()
        writer.close()

    server = await asyncio.start_server(handle, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    _dns(monkeypatch, "127.0.0.1")
    allow(f"n8n:{port}")
    url = f"http://n8n:{port}/x"
    try:
        async with transport.http_client() as client:
            with pytest.raises(httpx.ConnectError):
                await client.post(url, content=b"{}")
        assert hits == []
        with pytest.raises(ValueError, match="blocked address"):  # as the channel targets and links call it
            await webhooks.check_resolved(url)
        async with webhooks.http_client() as client:
            assert (await client.post(url, content=b"{}")).status_code == 200
        assert len(hits) == 1
    finally:
        server.close()
        await server.wait_closed()
