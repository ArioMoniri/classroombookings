"""Sample data for previews, "test gönder" and the renderer tests: rooms and periods of Bahar 2026 (A 201 is the TIP
room of the weekly grid, BME 419 the 102-seat cohort of docs/DATA_ANALYSIS.md; the 18-period grid starts 08:30, P3
10:10-11:00).

KVKK (#286): a sample never carries a personal name, not even an invented one that could be somebody's. People are
called by their part in the mail ("Örnek Kullanıcı"); ``tests/test_mail_samples.py`` keeps it that way."""

from __future__ import annotations

from typing import Any

#: stands for the panel's own address in the samples (a reserved name, RFC 2606: it opens nobody's site); a preview or
#: a test mail never shows it (:func:`sample_context` with ``base_url``)
BASE = "https://smartsched.example"

#: who appears in a sample, in the language of the mail
PEOPLE: dict[str, dict[str, str]] = {
    "tr": {"user": "Örnek Kullanıcı", "admin": "Örnek Yönetici", "approver": "Örnek Onaycı"},
    "en": {"user": "Sample User", "admin": "Sample Administrator", "approver": "Sample Approver"},
}

_WHAT = "A 201, 18.02.2026 P3-P5 10:10-12:30"
_ITEMS = {
    "tr": ["A 201, 18 Şubat 2026 Çarşamba P3 10:10-11:00", "A 201, 25 Şubat 2026 Çarşamba P3 10:10-11:00"],
    "en": ["A 201, Wednesday, 18 February 2026 P3 10:10-11:00", "A 201, Wednesday, 25 February 2026 P3 10:10-11:00"],
}

_COMMON: dict[str, Any] = {"name": "{user}", "org": "Örnek Üniversitesi", "base_url": BASE}

_CODE = "Kq7Zp2Lm9Xw4Rt8Vb3Nc"

_BY_KIND: dict[str, dict[str, dict[str, Any] | Any]] = {
    "password_reset": {
        "*": {
            "code": _CODE,
            "valid_hours": 24,
            "cta_url": f"{BASE}/reset-password#token={_CODE}",
        }
    },
    "invitation": {
        "*": {
            "inviter": "{admin}",
            "provider": "microsoft",
            "provider_name": "Kampüs girişi",
            "cta_url": f"{BASE}/login?invite=ornek",
        },
        "tr": {"expires": "16 Kasım 2026", "role": "Öğretim elemanı"},
        "en": {"expires": "16 November 2026", "role": "Teacher"},
    },
    "account_created": {
        "*": {
            "username": "ornek.kullanici",
            "actor": "{admin}",
            "method": "local",
            "valid_hours": 24,
            "cta_url": f"{BASE}/login",
        },
        "tr": {"role": "Öğretim elemanı"},
        "en": {"role": "Teacher"},
    },
    "new_device_sign_in": {
        "*": {"cta_url": f"{BASE}/profile#security"},
        "tr": {"when": "17 Ekim 2026 20:41", "device": "Safari, iPhone (İstanbul)"},
        "en": {"when": "17 October 2026 20:41", "device": "Safari, iPhone (Istanbul)"},
    },
    "booking_created": {"*": {"actor": "{admin}", "count": 2, "cta_url": f"{BASE}/bookings/mine"}, "items": True},
    "room_owner_booking": {
        "*": {"actor": "{admin}", "room": "A 201", "series": "", "cta_url": f"{BASE}/bookings"},
        "items": True,
    },
    "approval_submitted": {"*": {"what": _WHAT, "cta_url": f"{BASE}/bookings/mine?request=7"}},
    "approval_requested": {"*": {"who": "{user}", "what": _WHAT, "cta_url": f"{BASE}/approvals?request=7"}},
    "approval_approved": {"*": {"who": "{approver}", "what": _WHAT, "cta_url": f"{BASE}/bookings/mine?request=7"}},
    "approval_rejected": {
        "*": {
            "who": "{approver}",
            "what": _WHAT,
            "suggestions": ["A 101", "B 207"],
            "cta_url": f"{BASE}/find-room",
        },
        "tr": {"reason": "Kapasite yetersiz: 102 kişilik BME 419 için küçük"},
        "en": {"reason": "Not enough seats: too small for the 102-seat BME 419"},
    },
    "approval_withdrawn": {"*": {"who": "{user}", "what": _WHAT, "cta_url": f"{BASE}/approvals"}},
    "approval_expired": {"*": {"what": _WHAT, "cta_url": f"{BASE}/reserve"}},
    "booking_cancelled": {
        "*": {"actor": "{admin}", "count": 2, "reason": "replaced_by_series:8", "cta_url": f"{BASE}/find-room"},
        "items": True,
    },
    "booking_reminder": {
        "*": {"room": "A 201", "period": "P3 10:10-11:00", "when": "day_before", "cta_url": f"{BASE}/bookings/mine"},
        "tr": {"date": "18 Şubat 2026 Çarşamba"},
        "en": {"date": "Wednesday, 18 February 2026"},
    },
    "notification_digest": {
        "*": {"every": "daily", "bookings": 1, "unread": 1, "cta_url": f"{BASE}/my-bookings"},
        "tr": {"items": ["Rezervasyon: A 201, 18 Şubat 2026 P3 10:10-10:50", "Okunmadı: Talebiniz onaylandı"]},
        "en": {"items": ["Booking: A 201, 18 February 2026 P3 10:10-10:50", "Unread: Your request was approved"]},
    },
    "waitlist_offer": {
        "*": {
            "room": "A 201",
            "start": "10:10",
            "end": "11:00",
            "until": "09:40",
            "action": "request",
            "cta_url": f"{BASE}/my-bookings",
        },
        "tr": {"date": "18 Şubat 2026"},
        "en": {"date": "18 February 2026"},
    },
    "series_created": {
        "*": {"who": "{admin}", "room": "A 201", "count": 14, "series_id": 8, "cta_url": f"{BASE}/bookings/mine"},
        "tr": {"pattern": "her Çarşamba P3"},
        "en": {"pattern": "every Wednesday P3"},
        "items": True,
    },
    "series_changed": {
        "*": {"who": "{admin}", "room": "A 201", "series_id": 8, "cta_url": f"{BASE}/bookings/mine"},
        "tr": {"change": "saat P3 yerine P4 (11:00-11:50)"},
        "en": {"change": "time P4 (11:00-11:50) instead of P3"},
        "items": True,
    },
    "calendar_consent": {"*": {"state": "on", "provider": "google", "cta_url": f"{BASE}/profile#privacy"}},
    "kvkk_request": {
        "*": {"request_kind": "info", "status": "done", "cta_url": f"{BASE}/profile#privacy"},
        "tr": {"detail": "Verilerinizin kopyası Profil > Gizlilik bölümünde 7 gün indirilebilir."},
        "en": {"detail": "A copy of your data can be downloaded under Profile > Privacy for 7 days."},
    },
    "ai_usage_alert": {
        "*": {
            "who": "{admin}",
            "percent": 80,
            "used": "400.000",
            "limit": "500.000",
            "cta_url": f"{BASE}/admin/ai",
        },
        "tr": {"reset_date": "1 Kasım 2026"},
        "en": {"reset_date": "1 November 2026"},
    },
    "ops_alert": {
        "*": {"severity": "critical", "count": 12, "cta_url": f"{BASE}/admin/ops"},
        "tr": {
            "service": "Çözücü",
            "title": "çözücü işleri zaman aşımına uğruyor",
            "detail": "Son 15 dakikada 12 iş 900 sn sınırını aştı.",
            "first_seen": "17 Ekim 2026 20:05",
        },
        "en": {
            "service": "Solver",
            "title": "solver jobs time out",
            "detail": "12 jobs passed the 900 s limit in the last 15 minutes.",
            "first_seen": "17 October 2026 20:05",
        },
    },
    "timetable_published": {
        "*": {"term": "2026-BAHAR", "cta_url": f"{BASE}/timetable"},
        "tr": {"items": ["MAT 112 (1. şube): Salı P3 A 204 yerine Perşembe P5 A 101"]},
        "en": {"items": ["MAT 112 (section 1): Thursday P5 A 101 instead of Tuesday P3 A 204"]},
    },
    "booking_displaced": {
        "*": {"cta_url": f"{BASE}/bookings/mine"},
        "tr": {"items": ["18.02.2026 10:10-10:50 A 201"]},
        "en": {"items": ["18.02.2026 10:10-10:50 A 201"]},
    },
    "booking_conflict_resolved": {
        "*": {"term": "2026-BAHAR", "cta_url": f"{BASE}/bookings/mine"},
        "tr": {"items": ["A 201, 18 Şubat 2026 P3: A 106 dersliğine taşındı"]},
        "en": {"items": ["A 201, 18 February 2026 P3: moved to A 106"]},
    },
    "preference_accepted": {
        "*": {"who": "{admin}", "course": "BME 419", "cta_url": f"{BASE}/moderation/me"},
        "tr": {"what": "Çarşamba sabahları"},
        "en": {"what": "Wednesday mornings"},
    },
    "preference_rejected": {
        "*": {"who": "{admin}", "course": "BME 419", "cta_url": f"{BASE}/moderation/me"},
        "tr": {"what": "Çarşamba sabahları", "reason": "Çarşamba sabahı ortak dersler var"},
        "en": {"what": "Wednesday mornings", "reason": "Shared lectures run on Wednesday mornings"},
    },
    "smtp_test": {"*": {"host": "smtp.smartsched.example"}},
    # AU-B (two-step sign-in, passkeys, administrator resets)
    "mfa_enabled": {
        "*": {"cta_url": f"{BASE}/profile#security"},
        "tr": {"when": "18 Ekim 2026 09:12"},
        "en": {"when": "18 October 2026 09:12"},
    },
    "mfa_disabled": {
        "*": {"cta_url": f"{BASE}/profile#security"},
        "tr": {"when": "18 Ekim 2026 09:12"},
        "en": {"when": "18 October 2026 09:12"},
    },
    "mfa_app_changed": {
        "*": {"cta_url": f"{BASE}/profile#security"},
        "tr": {"when": "18 Ekim 2026 09:12"},
        "en": {"when": "18 October 2026 09:12"},
    },
    "mfa_reset_by_admin": {
        "*": {"actor": "{admin}", "cta_url": f"{BASE}/profile#security"},
        "tr": {"when": "18 Ekim 2026 09:12"},
        "en": {"when": "18 October 2026 09:12"},
    },
    "passkey_added": {
        "*": {"device": "iPhone", "cta_url": f"{BASE}/profile#security"},
        "tr": {"when": "18 Ekim 2026 09:12"},
        "en": {"when": "18 October 2026 09:12"},
    },
    "mfa_recovery_code_used": {
        "*": {"remaining": 9, "cta_url": f"{BASE}/profile#security"},
        "tr": {"when": "18 Ekim 2026 09:12"},
        "en": {"when": "18 October 2026 09:12"},
    },
    "passkey_removed": {
        "*": {"device": "YubiKey", "cta_url": f"{BASE}/profile#security"},
        "tr": {"when": "18 Ekim 2026 09:12"},
        "en": {"when": "18 October 2026 09:12"},
    },
    "recovery_codes_regenerated": {
        "*": {"cta_url": f"{BASE}/profile#security"},
        "tr": {"when": "18 Ekim 2026 09:12"},
        "en": {"when": "18 October 2026 09:12"},
    },
    "mfa_required": {"*": {"grace_days": 14, "cta_url": f"{BASE}/profile#security"}},
    "password_reset_link_by_admin": {
        "*": {"actor": "{admin}", "valid_hours": 24, "cta_url": f"{BASE}/reset-password#token={_CODE}"}
    },
}


def sample_context(kind: str, locale: str = "tr", base_url: str | None = None) -> dict[str, Any]:
    """Preview data for ``kind`` in ``locale`` (tr / en). ``base_url`` is the address of this panel, the one the button
    of a preview or test mail opens; ``""`` = none is set, so the mail has no button and says so, as a real mail does.
    ``None`` (the renderer's own tests) keeps the example address."""
    lang = "tr" if locale == "tr" else "en"
    entry = _BY_KIND.get(kind, {})
    out: dict[str, Any] = dict(_COMMON)
    out.update(entry.get("*", {}))
    out.update(entry.get(lang, {}))
    if entry.get("items") is True:
        out["items"] = list(_ITEMS[lang])
    people = {"{" + who + "}": name for who, name in PEOPLE[lang].items()}
    base = (base_url or "").rstrip("/")
    for key, value in out.items():
        if isinstance(value, str):
            value = people.get(value, value)
            out[key] = base + value[len(BASE) :] if base_url is not None and value.startswith(BASE) else value
    return out
