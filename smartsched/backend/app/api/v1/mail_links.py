"""Links of e-mails that work without signing in (:mod:`app.services.mail_links`): "stop these e-mails" and one booking
as a calendar file. The signed token in the path is the only credential; no cookie is read or set."""

from __future__ import annotations

from html import escape

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse, Response

from app.api.deps import DB
from app.models import User
from app.services import bookings_i18n, mail, mail_links
from app.services import notify_dispatch as nd

router = APIRouter(prefix="/mail", tags=["mail"])

_HEADERS = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow"}
_PAGE_HEADERS = {
    **_HEADERS,
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; "
    "base-uri 'none'; frame-ancestors 'none'",
}
_WORDS = {
    "tr": {
        "ask": "Bu e-postalar durdurulsun mu?",
        "off": "Bu e-postalar artık gelmeyecek",
        "on": "Bu e-postalar yeniden gelecek",
        "stop": "E-postaları durdur",
        "undo": "Geri al",
        "rest": "Uygulama içi bildirimler sürer. Diğer e-postalar değişmez; hepsi Profil › Bildirimler altında.",
        "gone": "Bu bağlantı artık geçerli değil",
        "gone_rest": "E-posta tercihlerinizi panelde Profil › Bildirimler altında değiştirebilirsiniz.",
    },
    "en": {
        "ask": "Stop these e-mails?",
        "off": "You will no longer get these e-mails",
        "on": "You will get these e-mails again",
        "stop": "Stop these e-mails",
        "undo": "Undo",
        "rest": "In-app notifications continue. Other e-mails do not change; all are under Profile › Notifications.",
        "gone": "This link is no longer valid",
        "gone_rest": "You can change your e-mail choices in the panel, under Profile › Notifications.",
    },
}
_PAGE = """<!doctype html><html lang="{lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>{title}</title><style>
:root{{color-scheme:light dark}}
body{{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,-apple-system,"Segoe UI",
Roboto,sans-serif;background:#f2f2f7;color:#1c1c1e}}
main{{box-sizing:border-box;width:100%;max-width:27rem;padding:2rem 1.5rem}}
h1{{margin:0 0 .5rem;font-size:1.375rem;line-height:1.3}}p,form{{margin:0 0 1rem}}.b{{font-weight:600}}
.s{{color:#55555c;font-size:.9375rem}}
button{{font:inherit;font-weight:600;min-height:44px;padding:0 1.25rem;border:0;border-radius:12px;
background:#0a63d1;color:#fff}}
button:focus-visible{{outline:3px solid #0a63d1;outline-offset:3px}}
@media (prefers-color-scheme:dark){{body{{background:#1c1c1e;color:#f2f2f7}}.s{{color:#b5b5bd}}}}
</style></head><body><main>{body}</main></body></html>"""


async def _page(db: DB, user: User | None, state: str, event: str | None = None) -> HTMLResponse:
    lang = await mail.resolve_locale(db, user=user)
    lang = "tr" if bookings_i18n.display_language(lang) == "tr" else "en"
    w = _WORDS[lang]
    parts = [f'<h1 role="status">{escape(w[state])}</h1>']
    if event is not None:
        parts.append(f'<p class="b">{escape(nd.EVENTS[event][0 if lang == "tr" else 1])}</p>')
        value, label = ("on", w["undo"]) if state == "off" else ("off", w["stop"])
        parts.append(f'<form method="post"><button name="to" value="{value}">{escape(label)}</button></form>')
    parts.append(f'<p class="s">{escape(w["gone_rest" if event is None else "rest"])}</p>')
    html = _PAGE.format(lang=lang, title=escape(w[state]), body="".join(parts))
    return HTMLResponse(html, status_code=404 if event is None else 200, headers=_PAGE_HEADERS)


@router.get("/off/{token}", response_class=HTMLResponse)
async def unsubscribe_page(token: str, db: DB) -> HTMLResponse:
    """Opened by hand: asks first. Link scanners open every address of an e-mail, so a GET never changes anything."""
    got = await mail_links.subscription(db, token)
    if got is None:
        return await _page(db, None, "gone")
    user, event = got
    on = (await nd.load_preferences(db, user.id)).event_on(event, nd.channel("email"))
    return await _page(db, user, "ask" if on else "off", event)


@router.post("/off/{token}", response_class=HTMLResponse)
async def unsubscribe(token: str, request: Request, db: DB) -> HTMLResponse:
    """RFC 8058 one-click (the mail program posts ``List-Unsubscribe=One-Click``) and the page's own button; ``to=on``
    is the undo."""
    got = await mail_links.subscription(db, token)
    if got is None:
        return await _page(db, None, "gone")
    user, event = got
    on = (await request.form()).get("to") == "on"
    await mail_links.switch(db, user, event, on)
    await db.commit()
    return await _page(db, user, "on" if on else "off", event)


@router.get("/calendar/{token}.ics")
async def booking_file(token: str, db: DB) -> Response:
    text = await mail_links.calendar_file(db, token)
    if text is None:
        raise HTTPException(404, "not found")
    await db.commit()  # the revision counters of the calendar entries
    return Response(
        text.encode("utf-8"),
        media_type="text/calendar; charset=utf-8",
        headers={**_HEADERS, "Content-Disposition": 'attachment; filename="rezervasyon.ics"'},
    )
