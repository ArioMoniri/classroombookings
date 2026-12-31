"""AI readiness: every gate between "an admin saved a key" and "a person gets an AI answer", in one list.

Owner report (December 2026): "the AI option and the AI in chat are not working" although a key was saved in the
panel. Each AI entry point has its own chain of switches (gateway key and provider, routes, the helper's own
switch and mode, the person's KVKK consent, limits, the deployed turn loop), each with its own screen, so an
administrator could not see *which* one was off. :func:`readiness` evaluates the whole chain and returns one
checklist (``GET /ai/admin/readiness``); :func:`fix` applies the one-click repairs an administrator may apply from
that list (``POST /ai/admin/readiness/fix``), each audited.

Gates (``state`` is ``ok`` | ``fail`` | ``warn`` | ``info``; ``fail`` means no AI answer can be produced):

====================  ======================================================  =====================================
id                    what                                                    fix
====================  ======================================================  =====================================
``key``               a provider with credentials (the panel-saved key)       link: Providers tab (the key is typed
                                                                              there; never through this endpoint)
``provider``          the provider the features resolve to is switched on     action ``enable_provider``
``transfer``          the provider's entry in the KVKK transfer register is   link: Providers tab (a KVKK decision;
                      complete (a local server needs none)                    never filled in here)
``routes``            every text feature resolves to a usable provider, the   action ``route_helper`` (writes the
                      ``helper`` to an explicit or default route              helper route; :mod:`app.ai.activation`)
``helper_enabled``    ``ai.helper.enabled``                                   action ``helper_enable``
``helper_mode``       ``ai.helper.mode == ai`` (``index`` hides the AI)       action ``helper_ai_mode``
``turn``              ``POST /helper/turn`` is mounted on this server         server update
``kvkk_personal``     ``kvkk.ai_personal_default`` and how many people hold   link: Admin › KVKK (a KVKK decision;
                      an active ``ai_personal`` grant (``excluded`` + 0        never flipped here)
                      grants = nobody gets a helper AI answer)
``budget``            the organisation's monthly budget (hard = refused)      link: Limits tab
``intake``            ``ai.intake_enabled`` (uploaded files; off by default)  link: Settings › AI (KVKK sign-off)
====================  ======================================================  =====================================

Nothing here reads or returns a key value; the provider rows carry only ``has_credentials`` / ``enabled``.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User
from app.models.kvkk import Consent

log = logging.getLogger(__name__)

ACTIONS = ("route_helper", "helper_enable", "helper_ai_mode", "enable_provider")
TEXT_FEATURES = ("chat", "rules", "explain", "booking_nl", "helper")


class ReadinessError(Exception):
    def __init__(self, status: int, code: str, tr: str, en: str) -> None:
        super().__init__(en)
        self.status, self.code, self.tr, self.en = status, code, tr, en


def _gate(
    gid: str,
    state: str,
    tr: str,
    en: str,
    *,
    who: str = "admin",
    fix: dict[str, Any] | None = None,
    **detail: Any,
) -> dict[str, Any]:
    return {"id": gid, "state": state, "who": who, "message": {"tr": tr, "en": en}, "fix": fix, "detail": detail}


def _link(href: str) -> dict[str, Any]:
    return {"kind": "link", "href": href}


def _action(action: str, **args: Any) -> dict[str, Any]:
    return {"kind": "action", "action": action, **args}


async def _grants(session: AsyncSession) -> int:
    q = (
        select(func.count(func.distinct(Consent.user_id)))
        .where(Consent.purpose == "ai_personal", Consent.withdrawn_at.is_(None))
    )  # fmt: skip
    return int((await session.execute(q)).scalar() or 0)


async def readiness(session: AsyncSession, *, turn_available: bool = True) -> dict[str, Any]:
    from app.ai import gateway as gw
    from app.ai.activation import helper_route_for
    from app.ai.helper import settings as hs
    from app.ai.helper import status as hst
    from app.ai.policy import ai_allowed
    from app.ai.providers import PROVIDERS, has_credentials
    from app.services import kvkk
    from app.services.ai_usage import org_state

    gates: list[dict[str, Any]] = []

    # 1. key: any provider with credentials
    with_creds: list[str] = []
    enabled_with_creds: list[str] = []
    for p in PROVIDERS:
        if PROVIDERS[p].keyless:
            continue
        if has_credentials(p, await gw.provider_secrets(session, p)):
            with_creds.append(p)
            if (await gw.provider_config(session, p)).get("enabled", True):
                enabled_with_creds.append(p)
    if with_creds:
        gates.append(
            _gate("key", "ok", "Bir yapay zekâ anahtarı kayıtlı.", "An AI key is saved.", providers=with_creds)
        )
    else:
        gates.append(
            _gate(
                "key",
                "fail",
                "Hiçbir sağlayıcı için anahtar kayıtlı değil. Sağlayıcılar sekmesinden bir anahtar ekleyin.",
                "No key is saved for any provider. Add one on the Providers tab.",
                fix=_link("/admin/ai?tab=providers"),
                providers=[],
            )
        )

    # 2. provider: the one the features resolve to is switched on
    resolved = {f: await gw.resolve_route(session, f) for f in TEXT_FEATURES}
    primary = resolved["helper"].route.provider or gw.DEFAULT_PROVIDER
    primary_label = PROVIDERS[primary].label_tr if primary in PROVIDERS else primary
    primary_label_en = PROVIDERS[primary].label_en if primary in PROVIDERS else primary
    if primary in PROVIDERS:
        cfg = await gw.provider_config(session, primary)
        # Anthropic has no on / off switch (the gateway ignores ``enabled`` for it, as does Sağlayıcılar)
        if primary != gw.DEFAULT_PROVIDER and not cfg.get("enabled", True):
            gates.append(
                _gate(
                    "provider",
                    "fail",
                    f"{primary_label} kapalı; anahtarı olsa da hiçbir istek gitmez.",
                    f"{primary_label_en} is switched off; nothing is sent even with a key.",
                    fix=_action("enable_provider", provider=primary),
                    provider=primary,
                )
            )
        elif not await gw.provider_usable(session, primary):
            gates.append(
                _gate(
                    "provider",
                    "fail",
                    f"{primary_label} için anahtar yok; özellikler bu sağlayıcıya yönleniyor.",
                    f"{primary_label_en} has no key; the features are routed to it.",
                    fix=_link("/admin/ai?tab=providers"),
                    provider=primary,
                )
            )
        else:
            gates.append(_gate("provider", "ok", f"{primary_label} açık ve anahtarı var.",
                               f"{primary_label_en} is on and has a key.", provider=primary))  # fmt: skip
    else:
        gates.append(
            _gate(
                "provider",
                "fail",
                "Bilinmeyen sağlayıcı.",
                "Unknown provider.",
                fix=_link("/admin/ai?tab=models"),
                provider=primary,
            )  # fmt: skip
        )

    # 2b. the transfer register: without a complete entry no personal data leaves (W3E-04)
    if primary in PROVIDERS:
        cfg = await gw.provider_config(session, primary)
        local = primary == "openai_compatible" and await asyncio.to_thread(gw.is_local_url, cfg.get("base_url"))
        lacks = gw.transfer_missing(primary, cfg, await gw.transfer_record(session, primary), local=local)
        if lacks:
            gates.append(
                _gate(
                    "transfer",
                    "fail",
                    f"{primary_label} için KVKK aktarım kaydı eksik; kişisel veri içerebilecek istekler gönderilmez.",
                    f"The KVKK transfer record of {primary_label_en} is incomplete; requests that may carry personal "
                    "data are not sent.",
                    who="kvkk",
                    fix=_link("/admin/ai?tab=providers"),
                    provider=primary,
                    missing=lacks,
                )
            )
        else:
            gates.append(_gate("transfer", "ok", "KVKK aktarım kaydı tamam.", "The KVKK transfer record is complete.",
                               who="kvkk", provider=primary))  # fmt: skip

    # 3. routes: every text feature to a usable provider, the helper routed
    features: dict[str, Any] = {}
    broken: list[str] = []
    for f, rr in resolved.items():
        usable = (
            rr.route.provider in PROVIDERS
            and bool(rr.route.model)
            and await gw.provider_usable(session, rr.route.provider)
        )
        features[f] = {"provider": rr.route.provider, "model": rr.route.model, "source": rr.source, "usable": usable}
        if not usable:
            broken.append(f)
    helper_reason = await hst.routing_reason(session)
    can_route = await helper_route_for(session) is not None
    if helper_reason is not None and can_route:
        gates.append(
            _gate(
                "routes",
                "fail",
                "Yardımcı henüz bir modele yönlendirilmedi; tek tıkla varsayılan sağlayıcıya yönlendirin.",
                "The helper is not routed to a model yet; route it to the default provider with one click.",
                fix=_action("route_helper"),
                features=features,
                helper_reason=helper_reason,
            )
        )
    elif broken or helper_reason is not None:
        gates.append(
            _gate(
                "routes",
                "fail",
                "Bazı özellikler anahtarı olmayan bir sağlayıcıya yönleniyor: " + ", ".join(broken or ["helper"]) + ".",
                "Some features are routed to a provider without a key: " + ", ".join(broken or ["helper"]) + ".",
                fix=_link("/admin/ai?tab=models"),
                features=features,
                helper_reason=helper_reason,
            )
        )
    else:
        gates.append(_gate("routes", "ok", "Her özellik kullanılabilir bir modele yönleniyor.",
                           "Every feature is routed to a usable model.", features=features))  # fmt: skip

    # 4-5. the helper's own switch and mode
    helper = await hs.load(session)
    if helper["enabled"]:
        gates.append(_gate("helper_enabled", "ok", "Yardımcı açık.", "The helper is on."))
    else:
        gates.append(
            _gate(
                "helper_enabled",
                "fail",
                "Yardımcı kurum genelinde kapalı.",
                "The helper is off for the institution.",
                fix=_action("helper_enable"),
            )  # fmt: skip
        )
    if helper["mode"] == "ai":
        gates.append(_gate("helper_mode", "ok", "Yardımcı yapay zekâ modunda.", "The helper is in AI mode."))
    else:
        gates.append(
            _gate(
                "helper_mode",
                "fail",
                "Yardımcı 'Yalnızca dizin' modunda: anahtar olsa da yapay zekâ kullanılmaz.",
                "The helper is in 'index only' mode: no AI is used even with a key.",
                fix=_action("helper_ai_mode"),
            )
        )

    # 6. the turn loop
    if turn_available:
        gates.append(_gate("turn", "ok", "Yanıt döngüsü bu sunucuda kurulu.", "The turn loop is on this server.",
                           who="server"))  # fmt: skip
    else:
        gates.append(
            _gate(
                "turn",
                "fail",
                "Yanıt döngüsü (POST /helper/turn) bu sunucuda yok; sunucu güncellemesi gerekir.",
                "The turn loop (POST /helper/turn) is not on this server; a server update is needed.",
                who="server",
            )  # fmt: skip
        )

    # 7. KVKK: what silence means, and how many people hold a grant (never changed here)
    default = await kvkk.ai_personal_default(session)
    grants = await _grants(session)
    people = int((await session.execute(select(func.count(User.id)))).scalar() or 0)
    if default == "included":
        gates.append(
            _gate(
                "kvkk_personal",
                "ok",
                "Yapay zekâ rızası: verilmemiş rıza 'dahil' sayılır; geri alan kişi dışarıda kalır.",
                "AI consent: a never-given consent counts as 'included'; a person who withdrew it stays out.",
                who="kvkk",
                default=default,
                grants=grants,
                people=people,
            )  # fmt: skip
        )
    else:
        tr = (
            f"Yapay zekâ rızası 'verilmedikçe hariç' (varsayılan): yardımcı yalnızca rızasını veren {grants} kişiye "
            f"yapay zekâ ile yanıt verir (toplam {people} hesap). Kişiler Profil › Gizlilik'ten rıza verir; kurum "
            "kararı Yönetim › KVKK'da."
        )
        en = (
            f"AI consent is 'excluded unless given' (the default): the helper answers with AI only for the {grants} "
            f"people who gave it (of {people} accounts). People give it under Profile › Privacy; the institution's "
            "decision is under Admin › KVKK."
        )
        gates.append(
            _gate(
                "kvkk_personal",
                "warn" if grants else "fail",
                tr,
                en,
                who="kvkk",
                fix=_link("/admin/kvkk"),
                default=default,
                grants=grants,
                people=people,
            )  # fmt: skip
        )

    # 8. the organisation's budget
    org = await org_state(session)
    state = str(org.get("state") or "none")
    if state == "hard":
        gates.append(_gate("budget", "fail", "Kurumun aylık yapay zekâ bütçesi doldu; yeni istekler reddediliyor.",
                           "The organisation's monthly AI budget is spent; new requests are refused.",
                           fix=_link("/admin/ai?tab=limits"), org=state))  # fmt: skip
    elif state == "soft":
        gates.append(_gate("budget", "warn", "Kurumun aylık yapay zekâ bütçesi sınıra yaklaştı.",
                           "The organisation's monthly AI budget is near its limit.",
                           fix=_link("/admin/ai?tab=limits"), org=state))  # fmt: skip
    else:
        gates.append(_gate("budget", "ok", "Bütçe sınırı aşılmadı.", "The budget is not exceeded.", org=state))

    # 9. file intake (a KVKK sign-off switch, informational)
    if await ai_allowed(session, "intake"):
        gates.append(_gate("intake", "ok", "Dosya içeriği yapay zekâya gönderilebilir (KVKK onayı kayıtlı).",
                           "Uploaded file content may be sent to the AI (KVKK sign-off recorded)."))  # fmt: skip
    else:
        gates.append(
            _gate(
                "intake",
                "info",
                "Dosyadan veri aktarımı kapalı: dosyalar yalnızca yerelde okunur (varsayılan).",
                "File intake is off: files are read locally only (the default).",
                fix=_link("/admin/ai#ai-policy"),
            )  # fmt: skip
        )

    failing = [g["id"] for g in gates if g["state"] == "fail"]
    return {"ready": not failing, "failing": failing, "gates": gates, "features": features}


async def fix(session: AsyncSession, action: str, *, actor: User | None, provider: str | None = None) -> dict[str, Any]:
    """Apply one repair (flushes; the caller commits and re-reads :func:`readiness`). Audited."""
    from app.ai import activation
    from app.ai import gateway as gw
    from app.ai.helper import settings as hs
    from app.ai.providers import PROVIDERS
    from app.services import audit

    if action not in ACTIONS:
        raise ReadinessError(422, "unknown_action", "Böyle bir onarım yok.", "There is no such repair.")
    reason = "Admin > AI readiness"
    if action == "route_helper":
        routes = await gw.get_routes(session)
        current = gw.Route.from_dict(routes["features"].get("helper"))
        if current is not None and (
            current.provider not in PROVIDERS or not await gw.provider_usable(session, current.provider)
        ):
            # the admin's helper route points at a provider that lost its key: replace it (audited)
            after = {"default": routes["default"], "features": dict(routes["features"])}
            after["features"].pop("helper", None)
            await gw.put_json(session, gw.ROUTES_KEY, after)
            why = f"{reason}: helper route to an unusable provider removed"
            await audit.record(session, "ai.routes", "setting", gw.ROUTES_KEY, before=routes, after=after,
                               actor=actor, reason=why)  # fmt: skip
        out = await activation.activate(session, actor=actor, reason=reason)
        if out["helper"] == "no_provider":
            raise ReadinessError(409, "no_provider", "Anahtarı olan bir sağlayıcı yok; önce bir anahtar ekleyin.",
                                 "No provider has a key; add one first.")  # fmt: skip
        return out
    if action in ("helper_enable", "helper_ai_mode"):
        before = await hs.load(session)
        patch = {"enabled": True} if action == "helper_enable" else {"mode": "ai"}
        after = await hs.save(session, patch)
        await audit.record(session, "ai.helper", "setting", "ai.helper", before=before, after=after, actor=actor,
                           reason=reason)  # fmt: skip
        return {"helper": patch}
    # enable_provider
    if not provider or provider not in PROVIDERS:
        raise ReadinessError(422, "unknown_provider", "Bilinmeyen sağlayıcı.", "Unknown provider.")
    key = f"ai.provider.{provider}.config"
    cfg = dict(await gw.get_json(session, key, {}))
    before_cfg = dict(cfg)
    cfg["enabled"] = True
    await gw.put_json(session, key, {k: v for k, v in cfg.items() if v is not None})
    await audit.record(session, "ai.provider", "setting", key, before={"config": before_cfg}, after={"config": cfg},
                       actor=actor, reason=reason)  # fmt: skip
    return {"provider": provider, "enabled": True}


__all__ = ["ACTIONS", "ReadinessError", "fix", "readiness"]
