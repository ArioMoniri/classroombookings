"""Which passwords are refused (#293), one rule for every way a password is set: profile, invitation, reset, forced
change, administrator, CSV import and the first set-up.

NIST SP 800-63B: a minimum length and a comparison with values that are known to be guessed first (common passwords,
repeated or sequential characters, the person's own name or address). No composition rules, no expiry. Passwords
that are already in use keep working: nothing is checked at sign-in.

The list of common passwords is our own: words that people start from, Turkish ones first, with the endings that are
usually added. A phrase of several words is not on it, even when one of them is. No published corpus was copied."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable
from functools import cache

#: what people start from; each is refused alone and with each ending of :data:`ENDINGS`
WORDS = (
    # Turkish
    "parola parolam sifre sifrem sifre1 yonetici ogretmen ogrenci ogretim akademi universite fakulte derslik kampus "
    "istanbul ankara izmir turkiye turkiyem ataturk anadolu cumhuriyet galatasaray fenerbahce besiktas trabzonspor "
    "askim canim bebegim hayatim seviyorum seniseviyorum annem babam mustafa mehmet ahmet fatma ayse merhaba gizli "
    "deneme bismillah allah kedi kopek papatya sultan kartal aslan karakartal cimbom hosgeldin hosgeldiniz selam "
    # English and names of products and roles
    "password passwd pass admin administrator root user guest welcome letmein login master secret default changeme "
    "test testing demo temp iloveyou monkey dragon football baseball sunshine princess superman batman shadow "
    "michael jordan qwerty qwertyuiop asdfgh asdfghjkl zxcvbn zxcvbnm azerty abc abcd abcdef computer internet "
    "google microsoft windows office student teacher school university smartsched classroombookings crbs"
).split()
YEARS = tuple(str(y) for y in range(2015, 2031))
ENDINGS = (
    "",
    *(str(d) for d in range(10)),
    *("12", "123", "1234", "12345", "123456", "1234567", "12345678", "123456789", "1234567890"),
    *("01", "10", "11", "00", "007", "111", "000", "321", "1903", "1905", "1907", "1923", "1967", "34", "06", "35"),
    *YEARS,
)
#: endings that are typed after all of these
MARKS = ("", "!", ".", "?", "*", "@", "#")
#: common ones that no word above makes
OTHERS = frozenset(
    "1q2w3e4r 1q2w3e4r5t 1q2w3e4r5t6y 1qaz2wsx 1qaz2wsx3edc qazwsxedc q1w2e3r4 q1w2e3r4t5 zaq12wsx trustno1 passw0rd "
    "p@ssw0rd p@ssword p4ssw0rd pa55word adm1n s1fre 5ifre par0la p4rola 147258369 159753456 741852963 "
    "qwerty123qwerty letmeinnow whatever starwars pokemon".split()
)
KEYBOARD = ("qwertyuiopğü", "asdfghjklşi", "zxcvbnmöç", "qwertyuıopğü", "1234567890")
_FOLD = str.maketrans("ıİşŞğĞüÜöÖçÇâÂîÎûÛ", "iissgguuooccaaiiuu")

MESSAGES: dict[str, tuple[str, str]] = {
    "password_common": (
        "Bu parola çok yaygın; ilk denenenler arasında. Başka bir parola seçin.",
        "This password is very common; it is among the first to be tried. Choose another one.",
    ),
    "password_pattern": (
        "Parola yinelenen ya da ardışık karakterlerden oluşuyor (aaaa, 1234, qwerty). Başka bir parola seçin.",
        "The password is made of repeated or sequential characters (aaaa, 1234, qwerty). Choose another one.",
    ),
    "password_personal": (
        "Parola adınızı, kullanıcı adınızı ya da e-posta adresinizi içeremez.",
        "The password cannot contain your name, username or e-mail address.",
    ),
}


def fold(text: str) -> str:
    """Case and Turkish letters do not make a password better: ``Şifre`` = ``sifre``."""
    text = unicodedata.normalize("NFKC", text).translate(_FOLD).lower()
    return "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c))


@cache
def _common() -> frozenset[str]:
    return frozenset(w + e for w in WORDS for e in ENDINGS) | OTHERS


def is_common(folded: str) -> bool:
    return any(folded.endswith(m) and folded[: len(folded) - len(m)] in _common() for m in MARKS)


def _step(a: str, b: str) -> bool:
    """``b`` follows ``a``: the same character, the next or the previous one, or its neighbour on a keyboard row."""
    if a == b or (a.isalnum() and b.isalnum() and abs(ord(a) - ord(b)) == 1) or {a, b} == {"9", "0"}:
        return True
    return any(a + b in row or b + a in row for row in KEYBOARD)


def is_pattern(folded: str) -> bool:
    """Repeated (``aaaa``, ``abcabcabc``) or sequential (``12345678``, ``qwertyuiop``) with at most four characters
    besides. A run counts from four characters on, so a year or "123" at the end of a phrase is no pattern."""
    n = len(folded)
    if n < 4:
        return False
    for size in range(1, n // 2 + 1):
        if n / size >= (2 if size <= 4 else 3) and (folded[:size] * (n // size + 1))[:n] == folded:
            return True
    covered, run = 0, 1
    for i in range(1, n + 1):
        if i < n and _step(folded[i - 1], folded[i]):
            run += 1
            continue
        if run >= 4:
            covered += run
        run = 1
    return covered > 0 and n - covered <= 4


def _plain(folded: str) -> str:
    return "".join(c for c in folded if c.isalnum())


def is_personal(folded: str, about: Iterable[str | None]) -> bool:
    """Contains the whole name, username or local part of the address, or is little else than parts of them (fewer
    than eight letters and digits besides: ``Yilmaz-2026``). A phrase with somebody's first name in it is fine."""
    rest = folded
    for value in about:
        whole = fold((value or "").split("@")[0]).strip()
        if len(whole) >= 4 and (whole in folded or (len(_plain(whole)) >= 8 and _plain(whole) in _plain(folded))):
            return True
        for part in re.split(r"[\W_]+", whole):
            if len(part) >= 4:
                rest = rest.replace(part, " ")
    return rest != folded and len(_plain(rest)) < 8


def problem(password: str, about: Iterable[str | None] = ()) -> str | None:
    """The code of the refusal (a key of :data:`MESSAGES`), or ``None`` for a password that may be used. The length
    is checked by the caller: it depends on the second factor."""
    folded = fold(password)
    if is_personal(folded, about):
        return "password_personal"
    if is_pattern(folded):
        return "password_pattern"
    return "password_common" if is_common(folded) else None
