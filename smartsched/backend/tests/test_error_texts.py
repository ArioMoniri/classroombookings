"""L197: no refusal reaches the Turkish interface with an English sentence only.

The first test reads every ``raise`` of the application (no imports): a refusal whose text is a plain English literal
needs an entry in ``app/core/error_texts.py``, or its own ``message_tr``. It is the gate that keeps new ones out.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path

import pytest
from app.core import error_texts

from tests.api_fixtures import login

APP = Path(__file__).resolve().parents[1] / "app"
#: service errors the routers pass on as the HTTP ``detail`` (their first text argument is what a person reads)
SERVICE_ERRORS = {
    "BookingError",
    "CalendarError",
    "ChatError",
    "Conflict",
    "DraftError",
    "FixError",
    "Invalid",
    "LearningError",
    "ModerationError",
    "NotFound",
    "PatternError",
    "PlanError",
    "StudioError",
    "UtilisationError",
    "_conflict",
    "_forbid",
}
TURKISH = re.compile(r"[çğışöüÇĞİŞÖÜ]")


def _texts(node: ast.AST | None) -> list[str]:
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return [node.value]
    if isinstance(node, ast.JoinedStr):
        return ["".join(str(v.value) if isinstance(v, ast.Constant) else "{}" for v in node.values)]
    if isinstance(node, ast.IfExp):
        return _texts(node.body) + _texts(node.orelse)
    if isinstance(node, ast.BoolOp):
        return [t for v in node.values for t in _texts(v)]
    return []


def _keys(node: ast.Dict) -> dict[str, ast.AST]:
    return {k.value: v for k, v in zip(node.keys, node.values, strict=True) if isinstance(k, ast.Constant)}


def _refusals(tree: ast.AST) -> list[tuple[int, str]]:
    out: list[tuple[int, str]] = []
    for call in ast.walk(tree):
        if not isinstance(call, ast.Call):
            continue
        name = call.func.id if isinstance(call.func, ast.Name) else getattr(call.func, "attr", "")
        if name == "HTTPException":
            detail = call.args[1] if len(call.args) > 1 else None
            detail = detail or next((k.value for k in call.keywords if k.arg == "detail"), None)
            if isinstance(detail, ast.Dict):
                keys = _keys(detail)
                spread = any(k is None for k in detail.keys)  # {**_msg(tr, en)}: its own Turkish
                if spread or {"tr", "message_tr"} & set(keys):
                    continue
                detail = keys.get("message")
            out += [(call.lineno, t) for t in _texts(detail)]
        elif name in SERVICE_ERRORS and not any("message_tr" == k.arg for k in call.keywords):
            texts = [t for a in call.args for t in _texts(a) if " " in t]
            if not any(TURKISH.search(t) for t in texts):
                out += [(call.lineno, t) for t in texts]
    return out


def test_every_english_refusal_has_a_turkish_sentence():
    missing = []
    for path in sorted(APP.rglob("*.py")):
        for line, text in _refusals(ast.parse(path.read_text(encoding="utf-8"))):
            if text in error_texts.MACHINE_CODES or TURKISH.search(text):
                continue
            if error_texts.turkish(text.replace("{}", "7")) is None:
                missing.append(f"{path.relative_to(APP)}:{line} {text!r}")
    assert not missing, "add these to app/core/error_texts.py (or give the refusal a message_tr):\n" + "\n".join(
        missing
    )


def test_the_scan_sees_a_new_english_refusal():
    tree = ast.parse('raise HTTPException(409, f"the {x} is asleep")\nraise StudioError(422, "nope, not today")')
    assert [t for _, t in _refusals(tree)] == ["the {} is asleep", "nope, not today"]
    assert error_texts.turkish("the cat is asleep") is None


#: an English sentence may name a Turkish term ("Evening (İÖ) programmes stay in the listed buildings")
ENGLISH = re.compile(r"\b(the|is|are|not|and|of|to|in|with|must|cannot|requires)\b", re.I)


def _turkish(node: ast.AST | None) -> list[str]:
    return [t for t in _texts(node) if TURKISH.search(t) and not ENGLISH.search(t)]


def _one_language(tree: ast.AST) -> list[tuple[int, str]]:
    """Sentences an English page would show in Turkish (#301): a Turkish text without its English one, or Turkish in the
    English one's place."""
    out: list[tuple[int, str]] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Dict):
            keys = _keys(node)
            spread = any(k is None for k in node.keys)  # ``{**refusal, ...}`` may carry the rest
            english = {"message_en", "en"} & set(keys)
            if "message_tr" in keys and not (english or "message" in keys or spread):
                out.append((node.lineno, "message_tr without message_en"))
            for k in english:
                out += [(node.lineno, t) for t in _turkish(keys[k])]
            if "message" in keys and not (english or spread):
                out += [(node.lineno, t) for t in _turkish(keys["message"])]
        elif isinstance(node, ast.Call) and getattr(node.func, "id", "") == "HTTPException":
            detail = (
                node.args[1]
                if len(node.args) > 1
                else next((k.value for k in node.keywords if k.arg == "detail"), None)
            )
            out += [(node.lineno, t) for t in _turkish(detail)]
    return out


#: where ``message_tr`` is added to a refusal that already says it in English
ADDS_TURKISH = {"core/error_texts.py", "main.py"}


def test_no_answer_has_a_turkish_sentence_only():
    found = [
        f"{path.relative_to(APP)}:{line} {text}"
        for path in sorted(APP.rglob("*.py"))
        for line, text in _one_language(ast.parse(path.read_text(encoding="utf-8")))
        if str(path.relative_to(APP)) not in ADDS_TURKISH
    ]
    assert not found, "\n".join(found)


def test_the_scan_sees_a_turkish_sentence_only():
    bad = """
raise HTTPException(409, "Bu tarih hiçbir dönemin içinde değil")
raise HTTPException(409, {"code": "x", "message_tr": "Kapalı"})
a = {"kind": "capacity", "message": f"{n} öğrenci sığmaz"}
b = {"message_en": "Tatil günü", "message_tr": "Tatil günü"}
"""
    good = """
raise HTTPException(409, "no term covers this day")
c = {"message": "closed", "message_tr": "Kapalı"}
d = {"message": "Tatil günü", "message_tr": "Tatil günü", "message_en": "Holiday"}
"""
    assert len(_one_language(ast.parse(bad))) == 4
    assert not _one_language(ast.parse(good))


def test_templates_fill_their_values_and_are_turkish():
    assert error_texts.turkish("a role named Danışman already exists") == "Danışman adlı bir rol zaten var."
    assert error_texts.turkish("file too large (max 20 MiB)") == "Dosya çok büyük (en çok 20 MB)."
    assert error_texts.turkish("run 12 not found") == "Çalıştırma bulunamadı."  # the specific entry wins
    assert error_texts.turkish("invite_expired") is None
    for en, tr in error_texts.TR.items():
        used = {int(x) for x in re.findall(r"\{(\d+)\}", tr)}
        assert not used or max(used) < en.count("{}"), en
        assert tr != en and tr.rstrip()[-1] in ".:0123456789}", en


def test_a_refusal_that_has_turkish_is_left_alone():
    assert error_texts.turkish_of({"code": "x", "message": "room not found", "message_tr": "Kendi metni"}) is None
    assert error_texts.turkish_of({"code": "x", "message": "room not found"}) == "Derslik bulunamadı."
    assert error_texts.turkish_of([{"msg": "field required"}]) is None


@pytest.mark.parametrize("path", ["/api/v1/rooms/999999", "/api/v1/runs/999999"])
async def test_the_response_keeps_detail_and_adds_the_turkish_line(client, path):
    r = await client.get(path, headers=await login(client))
    assert r.status_code == 404
    body = r.json()
    assert isinstance(body["detail"], str) and "not found" in body["detail"]
    assert body["message_tr"].endswith("bulunamadı.")
