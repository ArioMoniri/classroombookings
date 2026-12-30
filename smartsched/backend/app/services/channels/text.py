"""Messages of the external channels, in the recipient's language (Turkish or English).

External messages never reuse the notice's ``title`` / ``body``: those name the approver or the requester. They are
built from the structured ``Notice.data`` instead and carry only what docs/product/2026-10-15-integrations-options.md
§6 allows: room, dates, periods, the decision and the reason (never booking notes, never other people's names or
e-mail addresses).

``link_only`` (per channel, KVKK's strictest reading) carries no personal detail at all: "SmartSched'de yeni
bildirim" and the deep link. In that mode the outbox row itself keeps only the event, the language and the link.
"""

from __future__ import annotations

from datetime import date
from typing import Any

from app.services import slot_labels
from app.services.notify_dispatch import Notice

TITLE = "SmartSched"
LINK_ONLY: dict[str, tuple[str, str]] = {
    # (with a link, without one)
    "tr": (
        "SmartSched'de yeni bildirim var. Ayrıntılar: {link}",
        "SmartSched'de yeni bildirim var. Ayrıntılar için SmartSched'i açın.",
    ),
    "en": (
        "New notification in SmartSched. Details: {link}",
        "New notification in SmartSched. Open SmartSched for the details.",
    ),
}
FULL: dict[str, dict[str, str]] = {
    "approval.requested": {
        "tr": "Onay bekleyen derslik talebi: {what}",
        "en": "Room request awaiting approval: {what}",
    },
    "approval.approved": {"tr": "Derslik talebiniz onaylandı: {what}", "en": "Your room request was approved: {what}"},
    "approval.rejected": {
        "tr": "Derslik talebiniz reddedildi: {what}\nGerekçe: {reason}",
        "en": "Your room request was declined: {what}\nReason: {reason}",
    },
    "approval.withdrawn": {
        "tr": "Derslik talebinizi geri çektiniz: {what}",
        "en": "You withdrew your room request: {what}",
    },
    "approval.expired": {"tr": "Derslik talebinizin süresi doldu: {what}", "en": "Your room request expired: {what}"},
}
GENERIC = {"tr": "SmartSched bildirimi", "en": "SmartSched notification"}
VERIFY = {
    "tr": (
        "SmartSched doğrulama kodunuz: {code}. Kod 10 dakika geçerlidir. Bu isteği siz yapmadıysanız mesajı yok sayın."
    ),
    "en": (
        "Your SmartSched verification code: {code}. It is valid for 10 minutes. Ignore this message if you did not ask."
    ),
}
TEST = {
    "tr": "SmartSched test bildirimi: bu kanal çalışıyor.",
    "en": "SmartSched test notification: this channel works.",
}
LINKED = {
    "tr": "Bağlandı ✓ SmartSched bildirimleri artık bu sohbete gelecek. Kaldırmak için Profil > Bildirim kanalları.",
    "en": (
        "Linked ✓ SmartSched notifications will arrive in this chat. Remove it under Profile > Notification channels."
    ),
}
INVALID_CODE = {
    "tr": "Bağlantı kodu geçersiz ya da süresi dolmuş. SmartSched Profil sayfasından yeni bir bağlantı oluşturun.",
    "en": "The link code is invalid or expired. Create a new link on your SmartSched Profile page.",
}
STOPPED = {
    "tr": "SmartSched bildirimleri bu sohbete artık gönderilmeyecek.",
    "en": "SmartSched notifications will no longer be sent to this chat.",
}

#: payload keys a full-mode outbox row may keep (the allow-list of §6; no names, notes or e-mail addresses)
FULL_KEYS = ("room", "dates", "periods", "decision", "reason_code", "reason_note")


def lang_of(lang: str | None) -> str:
    return "tr" if (lang or "tr").lower().startswith(("tr", "türk", "turk")) else "en"


def both(table: dict[str, str], lang: str, **fmt: Any) -> str:
    return table[lang_of(lang)].format(**fmt)


def absolute(base: str, link: str | None) -> str | None:
    if not link or not base:
        return None
    if link.startswith(("https://", "http://")):
        return link
    return f"{base.rstrip('/')}/{link.lstrip('/')}"


def notice_payload(notice: Notice, lang: str, mode: str, base: str) -> dict[str, Any]:
    """What the outbox row keeps for one notice."""
    out: dict[str, Any] = {
        "event": notice.event,
        "lang": lang_of(lang),
        "mode": mode,
        "link": absolute(base, notice.link),
    }
    if mode == "link_only":
        return out
    data = dict(notice.data or {})
    if notice.event == "approval.rejected":
        out["reason_code"] = data.get("reason_code")
        out["reason_note"] = data.get("note") if data.get("reason_code") not in (None, "") or data.get("note") else None
    for key in ("room", "dates", "periods", "decision"):
        if key in data:
            out[key] = data[key]
    return {k: v for k, v in out.items() if k in (*FULL_KEYS, "event", "lang", "mode", "link")}


def day_label(d: date, lang: str) -> str:
    """#113: the reader's date order: TR ``25.12.2026``, EN ``25 Dec 2026`` (the UI shows "Fri 25 Dec")."""
    if lang_of(lang) == "tr":
        return f"{d:%d.%m.%Y}"
    from app.services.bookings_i18n import format_pattern

    return format_pattern(d, "d MMM yyyy", "en")


def what_label(payload: dict[str, Any], lang: str | None = "tr") -> str:
    """``A 102, 19.02.2026 1. ders 08:30-09:10`` (TR) / ``A 102, 19 Feb 2026 Period 1 08:30-09:10`` (EN) from the
    structured facts ``room``, ``dates`` (ISO), ``periods`` (the shape ``approvals.summary`` builds); periods in a row
    read ``3.-4. ders`` / ``Periods 3-4`` (#316), several dates ``25.12.2026 - 27.12.2026 (3 tarih)`` /
    ``25 Dec 2026 - 27 Dec 2026 (3 dates)``."""
    lang = lang_of(lang)
    dates: list[date] = []
    for raw in payload.get("dates") or []:
        try:
            dates.append(date.fromisoformat(str(raw)))
        except ValueError:
            continue
    dates.sort()
    periods = [p for p in payload.get("periods") or [] if isinstance(p, dict)]

    def bounds(p: dict[str, Any]) -> tuple[int, int]:
        start = int(p.get("start_period") or 0)
        return start, int(p.get("end_period") or 0) or start

    def named(p: dict[str, Any]) -> str:
        own = str(p.get("name") or "").strip()
        return slot_labels.span(*bounds(p), lang) if slot_labels.is_code(own) and bounds(p)[0] else own

    def one(p: dict[str, Any]) -> str:
        times = f"{p.get('start') or ''}-{p.get('end') or ''}".strip("-")
        return f"{named(p)} {times}".strip()

    if len(periods) == 1:
        span = one(periods[0])
    elif periods and all(
        int(b.get("start_period") or 0) == int(a.get("end_period") or 0) + 1
        for a, b in zip(periods, periods[1:], strict=False)
    ):
        first, last = periods[0], periods[-1]
        name = slot_labels.join(named(first), named(last), bounds(first)[0], bounds(last)[1], lang)
        span = f"{name} {first.get('start') or ''}-{last.get('end') or ''}".strip()
    else:
        span = ", ".join(one(p) for p in periods)
    if len(dates) == 1:
        when = day_label(dates[0], lang)
    elif dates:
        unit = "tarih" if lang == "tr" else "dates"
        when = f"{day_label(dates[0], lang)} - {day_label(dates[-1], lang)} ({len(dates)} {unit})"
    else:
        when = ""
    room = str(payload.get("room") or "").strip()
    return ", ".join(x for x in (room, f"{when} {span}".strip()) if x)


def render(payload: dict[str, Any]) -> tuple[str, str]:
    """(title, body) of an outbox row; the verification code is passed in decrypted by the caller."""
    lang = lang_of(payload.get("lang"))
    event = str(payload.get("event") or "")
    link = payload.get("link")
    if event == "channel.verify":
        return TITLE, both(VERIFY, lang, code=payload.get("code", ""))
    if event == "channel.test":
        return TITLE, both(TEST, lang)
    if payload.get("mode") != "full" or event not in FULL:
        with_link, without = LINK_ONLY[lang]
        return TITLE, with_link.format(link=link) if link else without
    reason = "-"
    if event == "approval.rejected":
        from app.services.approvals import reason_text

        reason = reason_text(payload.get("reason_code"), payload.get("reason_note"), lang)
    body = FULL[event][lang].format(what=what_label(payload, lang), reason=reason)
    if link:
        body = f"{body}\n{link}"
    return TITLE, body
