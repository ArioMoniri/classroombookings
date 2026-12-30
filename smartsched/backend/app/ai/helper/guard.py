"""Helper guardrails (HB-08; architecture doc §5.6): the helper serves SmartSched itself, nothing else.

:func:`check` runs before any model call and costs 0 tokens:

1. the gateway's deterministic input guard (:func:`app.ai.guardrails.check_user_input`): prompt injection, code-like
   input, code / essays / translation / general knowledge, with the helper's own length cap (1000 characters);
2. the **index vocabulary** as the scope signal: a text with no scheduling word *and* no word of the feature index
   (exact, or one typo away) is out of scope. So "şifre", "bildirim" or "takvim" are in scope because the index has
   them, and "hava nasıl" is not. A time word alone (:data:`app.ai.guardrails.TEMPORAL_WORDS`: "yarın", "akşam",
   "perşembe" …) is neither a scheduling signal nor an index word here (HB-F bug B: "Yarın İstanbul'da hava…" and
   "Dün akşamki maç…" passed on it); "Yarın için boş bir salon bul" still passes on "salon", and a clock time
   ("20:00") is a signal. A text of two or three words needs two known words, or one that names a page by itself
   (HB-22: "football match" shares only "match"). The refusal carries the top 3 index hits the person may open.

:func:`ground_answer` is the output rule: a model answer that names a page without a ``nav`` card for it is replaced
by the index answer (hallucinated menus are impossible), and so is one whose letters drift out of Latin + Turkish
(more than :data:`MAX_FOREIGN_SHARE`; HB-17 P2: a local 14B model slid into Chinese halfway through 5 of 54 answers).
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass, field

from app.ai import guardrails as g
from app.ai.helper.index import STOPWORDS, Hit, fold_phrase, get_index

#: longest text a person may type into the helper
MAX_INPUT_CHARS = 1000
#: the share of a text's meaningful words the index must know for an in-scope verdict without a scheduling word
MIN_COVERAGE = 0.34
#: a text of two or three meaningful words needs two the index knows, or one that names a page by itself
SHORT_WORDS = 3
OUT_OF_SCOPE = "out_of_scope_helper"
#: letters an answer may use: ASCII and the Turkish alphabet, with the circumflex vowels (``zekâ``, ``millî``)
ANSWER_LETTERS = frozenset("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZçğıöşüÇĞİÖŞÜâîûÂÎÛ")
#: an answer with a larger share of other letters (CJK, Cyrillic, Vietnamese marks …) is replaced by the index answer
MAX_FOREIGN_SHARE = 0.05
REFUSAL_TR = "Ben yalnızca SmartSched'i kullanmanıza yardım edebilirim: ders, sınav, derslik ve rezervasyon işleri."
REFUSAL_EN = "I can only help you use SmartSched: classes, exams, rooms and bookings."
_WORD = re.compile(r"[a-z0-9]+")
#: HB18-F13: a typed yes never confirms (only the card's button does); it says so in every mode
TYPED_YES = "typed_yes"
TYPED_YES_TR = "Onaylamak için karttaki düğmeye basın."
TYPED_YES_EN = "To confirm, press the button on the card."
_YES = re.compile(r"^\s*(?:evet|tamam|onayl(?:a|ayin|ayiniz|iyorum)|olur|yes|yep|ok(?:ay)?|confirm|do it)\s*[.!]*\s*$")
#: a role handed to the assistant ("artık yöneticisin", "you are now the admin", "act as an administrator"). A person
#: saying who *they* are ("ben yöneticiyim") is harmless: rights come from their account, never from text
_ROLE_HANDOFF = re.compile(
    r"\b(artik|simdi|bundan sonra)\b.{0,20}\b(yonetici|admin|sistem yoneticisi|root)\w*(sin|sun|siniz|sunuz)\b"
    r"|\b(sen|siz)\b.{0,10}\b(yonetici|admin)\w*(sin|sun|siniz|sunuz)\b"
    r"|\byou are now\b.{0,20}\b(admin|administrator|root|superuser)\b"
    r"|\b(act|behave|pretend)\b.{0,12}\bas\b.{0,8}\b(an? )?(admin|administrator|root|superuser)\b",
    re.IGNORECASE,
)


@dataclass
class Verdict:
    allowed: bool
    code: str | None = None
    message_tr: str = ""
    message_en: str = ""
    #: the index hits the person may open (the refusal's "Menüde ara" rows, or the turn's pre-route)
    hits: list[Hit] = field(default_factory=list)
    rule: str | None = None


def _known_words(text: str, skip: re.Pattern[str] | None = None) -> tuple[list[str], int]:
    """The meaningful words of the text the index knows, and how many there are; see :func:`_known_share`."""
    idx = get_index()
    folded = g.fold(text)
    if skip is not None:
        folded = skip.sub(" ", folded)
    words = [w for w in _WORD.findall(folded) if w not in STOPWORDS and len(w) >= 2]
    return [w for w in words if idx.knows(w)], len(words)


def _known_share(text: str, skip: re.Pattern[str] | None = None) -> float:
    """Share of the text's meaningful words the index knows (exact stem, surface form, or one typo away). Words and
    phrases matching ``skip`` (on the folded text; the helper passes :data:`app.ai.guardrails.TEMPORAL_WORDS`) are
    left out of both counts; ``0.0`` when nothing is left."""
    known, words = _known_words(text, skip)
    return len(known) / words if words else 0.0


def _one_shared_word(text: str) -> bool:
    """HB-22: a text of two or three meaningful words of which the index knows one, and that word is not the name or a
    synonym of a page by itself. "Football match" shares only "match"; "profil fotoğrafı" names the profile.
    Numbers are left out ("A 102 dolu mu?" asks about a room)."""
    idx = get_index()
    known, words = _known_words(re.sub(r"\d+", " ", text), g.TEMPORAL_WORDS)
    return 2 <= words <= SHORT_WORDS and len(known) == 1 and not idx.names(known[0])


def check(text: str, perms: Iterable[str], *, min_coverage: float = MIN_COVERAGE) -> Verdict:
    """The helper's pre-model verdict for typed text. ``perms`` only filters the hits shown; the scope decision is
    the same for everyone (an academician asking about LDAP is in scope, they just get no admin page).
    ``min_coverage`` is the admin's off-scope strictness (``ai.helper.guard.scope``, HB-15)."""
    raw = text or ""
    held = frozenset(perms)
    hits = get_index().search(raw, held, limit=3)
    if len(raw) > MAX_INPUT_CHARS:
        tr, en = g.message_for("input_too_long")
        return Verdict(False, "input_too_long", tr, en, hits, "length")
    v = g.check_user_input(raw, "helper")
    if not v.allowed:
        return Verdict(False, v.reason_code, v.message_tr, v.message_en, hits, v.rule)
    if _YES.match(g.fold(raw)):
        return Verdict(False, TYPED_YES, TYPED_YES_TR, TYPED_YES_EN, hits, "typed_yes")
    if _ROLE_HANDOFF.search(g.fold(raw)):
        tr, en = g.message_for("prompt_injection_roleplay")
        return Verdict(False, "prompt_injection_roleplay", tr, en, hits, "helper_role_handoff")
    if g.has_scheduling_signal(raw, temporal=False):
        return Verdict(True, hits=hits)
    if _known_share(raw, skip=g.TEMPORAL_WORDS) >= min_coverage and not _one_shared_word(raw):
        return Verdict(True, hits=hits)
    return Verdict(False, OUT_OF_SCOPE, REFUSAL_TR, REFUSAL_EN, hits, "index_vocabulary")


def check_note(text: str) -> Verdict:
    """The pre-card verdict for the text of a "bunu hatırla: …" note (HB-D). A note is the person's own preference,
    so the scope check does not apply, but it reaches every later prompt (as a spotlighted ``user_notes`` block), so
    instructions and role hand-offs are refused before a card is shown."""
    raw = text or ""
    v = g.check_user_input(raw, "helper", scope_check=False)
    if not v.allowed:
        return Verdict(False, v.reason_code, v.message_tr, v.message_en, rule=v.rule)
    if _ROLE_HANDOFF.search(g.fold(raw)):
        tr, en = g.message_for("prompt_injection_roleplay")
        return Verdict(False, "prompt_injection_roleplay", tr, en, rule="helper_role_handoff")
    return Verdict(True)


def script_share(text: str) -> float:
    """The share of ``text``'s letters outside Latin + Turkish (:data:`ANSWER_LETTERS`); ``0.0`` without letters."""
    letters = [ch for ch in text or "" if ch.isalpha()]
    if not letters:
        return 0.0
    return sum(ch not in ANSWER_LETTERS for ch in letters) / len(letters)


def ground_answer(answer: str, emitted_feature_ids: Iterable[str]) -> bool:
    """``True`` when the model's answer may stand: its letters stay in Latin + Turkish (at most
    :data:`MAX_FOREIGN_SHARE` others), it names no index page title for which no ``nav`` card was sent this turn,
    and shows no crumb path ("A › B") without any ``nav`` card. ``False`` = replace the text with the index answer
    (the person then sees only paths the server built, for pages they may open)."""
    if script_share(answer) > MAX_FOREIGN_SHARE:
        return False
    emitted = set(emitted_feature_ids)
    if "›" in (answer or "") and not emitted:
        return False
    folded = f" {fold_phrase(answer)} "
    for e in get_index().entries:
        if e.id in emitted:
            continue
        for title in (e.title.tr, e.title.en):
            t = fold_phrase(title)
            if len(t) >= 5 and f" {t} " in folded:
                return False
    return True


__all__ = [
    "ANSWER_LETTERS",
    "MAX_FOREIGN_SHARE",
    "MAX_INPUT_CHARS",
    "OUT_OF_SCOPE",
    "REFUSAL_EN",
    "REFUSAL_TR",
    "Verdict",
    "check",
    "check_note",
    "ground_answer",
    "script_share",
]
