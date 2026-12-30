"""What the helper's status chip shows (helper.md §5.2, ask A6): ``GET /helper/status``.

Owner default (2026-10-18): the helper is **index-only** (search, "Nerede?", shortcuts; nothing leaves the server)
until an admin routes the ``helper`` feature to a model. First the admin's ``ai.helper`` setting (HB-15,
:mod:`app.ai.helper.settings`): ``enabled: false`` or every audience of the person switched off gives
``enabled: false`` (the client hides the helper; ``reason`` ``disabled`` / ``audience_off``), and ``mode: index``
gives ``reason: index_mode``. Then AI mode needs all of:

1. an explicit ``helper`` route (``ai.routes.features.helper``; the institution's default route does not count). Since
   2026-11-02 saving a key in the panel or at deploy time writes it when missing (:mod:`app.ai.activation`);
2. the routed provider usable (enabled, credentials present);
3. the person's ``ai_personal`` consent (the helper is a personal feature; withdrawing it also clears the notes); with
   the admin's ``kvkk.ai_personal_default = included`` a person who never withdrew it counts too
   (:func:`app.services.kvkk.ai_personal_ok`; the default ``excluded`` needs an active grant);
4. the turn loop deployed (``POST /helper/turn``, HB-06, lane HB-B).

Otherwise ``mode`` is ``index`` and ``reason`` says which step is missing. The provider name comes from the routing
config (``app.ai.providers.PROVIDERS``), never from the model; ``provider_kind`` is ``local`` when the provider's
base URL resolves to a private address (HB-13). Read-only: nothing here writes.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession
from starlette.routing import Match, Mount

TURN_PATH = "/api/v1/helper/turn"

REASONS: dict[str, tuple[str, str]] = {
    "disabled": (
        "Yardımcı kurumunuzda kapalı; menü ve arama çalışmaya devam eder.",
        "The helper is switched off at your institution; the menus and search keep working.",
    ),
    "audience_off": (
        "Yardımcı sizin kullanıcı grubunuz için kapalı; menü ve arama çalışmaya devam eder.",
        "The helper is switched off for your user group; the menus and search keep working.",
    ),
    "index_mode": (
        "Yardımcı rehber modunda: arama, 'Nerede?' ve kısayollar çalışır; yapay zekâ kullanılmaz.",
        "The helper is in guide mode: search, 'Where?' and shortcuts work; no AI is used.",
    ),
    "not_routed": (
        "Yardımcı şu an rehber modunda: arama, 'Nerede?' ve kısayollar çalışır. Yapay zekâyı yöneticiniz açar.",
        "The helper is in guide mode: search, 'Where?' and shortcuts work. Your administrator switches on the AI.",
    ),
    "provider_unusable": (
        "Yardımcının yapay zekâ sağlayıcısı şu an kullanılamıyor; arama ve kısayollar çalışıyor.",
        "The helper's AI provider is not available right now; search and shortcuts work.",
    ),
    "consent_missing": (
        "Yapay zekâ yanıtları için Profil › Gizlilik'te rızanız gerekir; arama ve kısayollar çalışıyor.",
        "AI answers need your consent under Profile › Privacy; search and shortcuts work.",
    ),
    "turn_unavailable": (
        "Yardımcının yapay zekâ yanıtları henüz bu sunucuda yok; arama ve kısayollar çalışıyor.",
        "AI answers are not on this server yet; search and shortcuts work.",
    ),
}
ON = ("Yardımcı yapay zekâ ile yanıtlar.", "The helper answers with AI.")


def turn_registered(app: Any) -> bool:
    """Whether the turn loop's route is mounted (HB-06). Included routers are wrapped (FastAPI ≥ 0.140), so the
    flat route list misses them and every route is asked whether it serves the path. (The OpenAPI schema knows it too,
    but building it took 2 s on the event loop at the first page load after a start.) A mount says yes to anything."""
    scope = {"type": "http", "method": "POST", "path": TURN_PATH, "root_path": "", "headers": [], "query_string": b""}
    return any(r.matches(dict(scope))[0] is Match.FULL for r in getattr(app, "routes", ()) if not isinstance(r, Mount))


async def routing_reason(session: AsyncSession) -> str | None:
    """``not_routed`` / ``provider_unusable`` / ``None`` (an admin routed ``helper`` to a usable provider).

    An explicit ``helper`` route counts, and so does the institution's **default** route (``ai.routes.default``): an
    admin who picked a default model on Modeller chose it for every feature (owner decision 2026-11-02, one stored
    key switches the AI on; before, a key saved for a non-Anthropic provider plus a default route left the helper in
    guide mode with ``not_routed`` and no way to see why). Only the ``legacy`` fallback (nothing configured) does
    not."""
    from app.ai import gateway as gw
    from app.ai.providers import PROVIDERS

    resolved = await gw.resolve_route(session, "helper")
    if resolved.source not in ("feature", "default") or not resolved.route.model:
        return "not_routed"
    provider = resolved.route.provider
    if provider not in PROVIDERS or not await gw.provider_usable(session, provider):
        return "provider_unusable"
    return None


async def helper_status(session: AsyncSession, user_id: int, *, turn_available: bool) -> dict[str, Any]:
    from app.ai import gateway as gw
    from app.ai.helper import settings as hs
    from app.ai.providers import PROVIDERS
    from app.models import User
    from app.services import kvkk
    from app.services.bookings_perms import load_access

    def off(reason: str, *, enabled: bool = True) -> dict[str, Any]:
        tr, en = REASONS[reason]
        return {
            "mode": "index",
            "enabled": enabled,
            "reason": reason,
            "provider_kind": None,
            "provider_label": None,
            "fallback_active": False,
            "message": {"tr": tr, "en": en},
        }

    user = await session.get(User, user_id)
    if user is not None:
        pol = await hs.policy(session, await load_access(session, user))
        if not pol.enabled:
            return off(pol.reason or "disabled", enabled=False)
        if pol.mode == "index":
            return off("index_mode")
    reason = await routing_reason(session)
    if reason is not None:
        return off(reason)
    if not await kvkk.ai_personal_ok(session, user_id):
        return off("consent_missing")
    if not turn_available:
        return off("turn_unavailable")
    resolved = await gw.resolve_route(session, "helper")
    provider = resolved.route.provider
    cfg = await gw.provider_config(session, provider)
    spec = PROVIDERS[provider]
    local = gw.is_local_url(str(cfg.get("base_url") or "")) if cfg.get("base_url") else False
    return {
        "mode": "ai",
        "enabled": True,
        "reason": None,
        "provider_kind": "local" if local else "cloud",
        "provider_label": {"tr": spec.label_tr, "en": spec.label_en},
        # the turn loop knows when it fell back (HB-B); the chip shows "Bulut · yedek" from its SSE event
        "fallback_active": False,
        "message": {"tr": ON[0], "en": ON[1]},
    }


__all__ = ["REASONS", "TURN_PATH", "helper_status", "routing_reason", "turn_registered"]
