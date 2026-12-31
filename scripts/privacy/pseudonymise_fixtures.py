#!/usr/bin/env python3
"""KVKK: replace the names of real people in the committed test data by invented ones, in place.

    cd smartsched/backend
    python ../../scripts/privacy/pseudonymise_fixtures.py --salt-file SALT [--extra EXTRA.json] [--review OUT.txt]
           [--text FILE ...] [--dry-run]

``SALT`` holds a random value; it is created when missing and must stay **outside** the repository, like ``EXTRA``
and ``OUT``: with the salt and the old git history somebody could rebuild the table of names. The script never prints
or stores that table; its output is counts only.

What it does
* Collects people from the instructor columns of the three planning lists (``tests/fixtures/*.xlsx``) and from
  ``EXTRA`` (people named only in a grid cell, a comment, a file property or a sentence, found by reading ``OUT``).
* Groups the spellings of one person: case, Turkish / ASCII letters, a missing middle name or second surname, initials,
  a typo of one or two letters, two words written as one.
* Gives every surname one invented surname (people who shared a surname still do) and every person own invented given
  names. The choice is a keyed hash (HMAC-SHA-256 with the salt), so one salt always gives the same result.
* Rewrites word by word: titles, separators, spaces, line breaks and upper / lower case stay. A variant spelling becomes
  the same kind of variant of the invented name (``Pınarlı`` / ``Pinarli``; one letter missing; two letters swapped).
* Edits the XML parts of a workbook directly and copies every other byte (openpyxl would drop external links, pivot
  caches, printer settings and rich text runs). ``compare_workbooks.py`` checks the result.
* Writes ``tests/fixtures/invented_names.json``: the invented words that may appear, for the guard test
  ``tests/test_fixture_names_guard.py``. Everything in it can be read in the fixtures anyway.

``--text`` rewrites the same people in text files instead (tests, docs, recorded API answers; the workbooks are not
touched); JSON ``\\u`` escapes are kept.

EXTRA.json (all keys optional)
    {"names": ["Given Surname", ...],                     more people
     "same": [["Given Surname", "Givne Surnme"], ...],     spellings of one person the script cannot see
     "lone": [["regex on the text", "word", "Given Surname"], ...],   one word that means that person
     "digits": ["1234"],                                   phone extensions written next to a name
     "not": ["Dış Hoca"]}                                  cell texts that are not people

After it: rebuild ``tests/fixtures/universal`` with ``build_all.py`` and run ``compare_workbooks.py``.
"""

from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import re
import secrets
import sys
import unicodedata
import zipfile
from collections import Counter, defaultdict
from collections.abc import Iterable, Iterator
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import invented_pool as pool  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
FIXTURES = ROOT / "smartsched" / "backend" / "tests" / "fixtures"
#: workbook -> instructor columns (0-based) of its first sheet
NAME_COLUMNS = {
    "bahar_derslik_planlama_listesi_v5.xlsx": (18, 19),
    "guz_derslik_planlama_2026_2027_v2.xlsx": (18, 19),
    "final_planlama_listesi_2026_v2.xlsx": (6,),
}

TITLES = set(
    "prof doc dr ogr ogretim uyesi uye gor ars uzm egt okt ecz yrd asst assoc tek og uy egit psk gr go ogt org doktor "
    "gorevlisi egitmen der r".split()
)
#: a segment with one of these words or word starts (folded) is a unit, a delivery mode or a sentence, not a person
NOT_A_PERSON = re.compile(
    r"(?:^|\s)(?:(?:tum|yuz|a s|tic|yok|evet|icin|bu|not|abd|dali|daha|ders|lab|okul|sonra|staj|talep)(?!\w)|"
    r"bolum|fakulte|enstitu|merkez|hastane|koordinat|mudur|daire|birim|department|faculty|program|dersin|dersle|dersli|"
    r"kulup|toplanti|sinav|seminer|egitim|klinik|unite|anabilim|diller|ortak|akademik|doktora|"
    r"danisman|belirle|olmas|tanimla|guncelle|cozum|teknoloji|teknik|zumre|yuze|donem|hoca|giris|yoklama|"
    r"rektor|uzem|online|hibrit|asenkron|yetki|ogrenci|sinif|lutfen|anlatan|diger|"
    r"alinacak|yapil|gerekli|bilisim)"
)
SPLIT = re.compile(r"[,;/&\n\r+():]+|\s-\s?|-\s|\s{3,}|\s+ve\s+")
WORD = re.compile(r"(?:Dr|Prof|Doç|Gör)(?=[A-ZÇĞİÖŞÜ][a-zçğıöşü])|[^\W\d_]+")
JOIN = re.compile(r"(?:[\s.\-]|%20)*")


# ------------------------------------------------------------------------------------------------ letters


def lower_tr(s: str) -> str:
    return s.replace("I", "ı").replace("İ", "i").lower()


def upper_tr(s: str) -> str:
    return s.replace("i", "İ").replace("ı", "I").upper()


def fold(s: str) -> str:
    """Case, Turkish letters and accents removed: ``PINARLI`` = ``Pınarlı`` = ``pinarli``."""
    s = unicodedata.normalize("NFD", lower_tr(s).replace("ı", "i"))
    return "".join(c for c in s if not unicodedata.combining(c))


def recase(word: str, like: str) -> str:
    """``word`` (lower case) with the letter case of ``like``, position by position; the last one repeats."""
    out = []
    for i, ch in enumerate(word):
        src = like[min(i, len(like) - 1)]
        up = src.isupper() if len(like) > 1 or i == 0 else False
        out.append(upper_tr(ch) if up else ch)
    return "".join(out)


def script_ops(a: str, b: str) -> list[tuple[str, int, str]]:
    """Edits that turn ``a`` into ``b`` (optimal string alignment): (swap|sub|del|ins, index in a, letter)."""
    n, m = len(a), len(b)
    d = [[i + j if not i or not j else 0 for j in range(m + 1)] for i in range(n + 1)]
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] != b[j - 1]))
            if i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1]:
                d[i][j] = min(d[i][j], d[i - 2][j - 2] + 1)
    ops: list[tuple[str, int, str]] = []
    i, j = n, m
    while i or j:
        if i and j and a[i - 1] == b[j - 1] and d[i][j] == d[i - 1][j - 1]:
            i, j = i - 1, j - 1
        elif i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1] and d[i][j] == d[i - 2][j - 2] + 1:
            ops.append(("swap", i - 2, ""))
            i, j = i - 2, j - 2
        elif i and j and d[i][j] == d[i - 1][j - 1] + 1:
            ops.append(("sub", i - 1, b[j - 1]))
            i, j = i - 1, j - 1
        elif i and d[i][j] == d[i - 1][j] + 1:
            ops.append(("del", i - 1, ""))
            i -= 1
        else:
            ops.append(("ins", i, b[j - 1]))
            j -= 1
    return ops[::-1]


def distance(a: str, b: str) -> int:
    return len(script_ops(a, b))


def mimic(canonical: str, variant: str, base: str) -> str:
    """``variant`` is a spelling of ``canonical``: the same kind of spelling of ``base``."""
    if variant == canonical:
        return base
    if variant == fold(canonical):  # typed without Turkish letters
        return fold(base)
    if fold(variant) == canonical:  # the usual spelling has no Turkish letters, this one does
        for op, _, ch in script_ops(canonical, variant):
            at = [i for i, c in enumerate(base) if c == fold(ch)]
            if op == "sub" and at:
                base = base[: at[-1]] + ch + base[at[-1] + 1 :]
        return base
    if distance(fold(canonical), fold(variant)) > 2:  # another transliteration: one vowel differs
        vowels = dict(zip("aeıioöuü", "eaiıuüoö", strict=True))
        at = [i for i, c in enumerate(base) if i and c in vowels] or [0]
        return base[: at[0]] + vowels.get(base[at[0]], base[at[0]]) + base[at[0] + 1 :]
    out = base
    for op, i, ch in reversed(script_ops(canonical, variant)):
        at = max(1, min(len(out) - 2, round(i * len(out) / max(1, len(canonical)))))
        if op == "sub" and fold(ch) == fold(canonical[i]):  # another accent on the same letter
            same = [k for k, c in enumerate(out) if c == canonical[i]]
            if same:
                k = min(same, key=lambda k: abs(k - at))
                out = out[:k] + ch + out[k + 1 :]
                continue
            twins = {"ı": "i", "i": "ı", "ö": "o", "o": "ö", "ü": "u", "u": "ü", "ş": "s", "s": "ş", "ç": "c", "ğ": "g"}
            k = next((k for k, c in enumerate(out) if k and c in twins), None)
            if k is not None:
                out = out[:k] + twins[out[k]] + out[k + 1 :]
        elif op == "swap":
            k = next((k for k in [*range(at, len(out) - 1), *range(1, at)] if out[k] != out[k + 1]), 0)
            out = out[:k] + out[k + 1] + out[k] + out[k + 2 :]
        elif op == "del":
            out = out[:at] + out[at + 1 :]
        elif op == "ins":
            out = out[:at] + (ch if fold(out[at]) != fold(ch) else "r") + out[at:]
        else:
            out = out[:at] + (ch if fold(out[at]) != fold(ch) else "r") + out[at + 1 :]
    return out


# ------------------------------------------------------------------------------------------------ people


class Find:
    """Union-find over hashable items."""

    def __init__(self) -> None:
        self.up: dict = {}

    def root(self, x):  # type: ignore[no-untyped-def]
        self.up.setdefault(x, x)
        while self.up[x] != x:
            self.up[x] = self.up[self.up[x]]
            x = self.up[x]
        return x

    def join(self, a, b) -> None:  # type: ignore[no-untyped-def]
        ra, rb = self.root(a), self.root(b)
        if ra != rb:
            self.up[max(ra, rb)] = min(ra, rb)


def words(text: str) -> list[str]:
    return [m.group() for m in WORD.finditer(text)]


def segments(cell: str) -> Iterator[list[str]]:
    """The people of one instructor cell, as word lists without titles."""
    for part in SPLIT.split(cell):
        run: list[str] = []
        for w in [*words(part), None]:
            if w is not None and not (fold(w) in TITLES and (len(w) > 1 or w == "r")):
                run.append(w)
                continue
            if run:
                yield run
            run = []


Name = tuple[str, ...]


class People:
    def __init__(self, salt: bytes, extra: dict) -> None:
        self.salt = salt
        self.spellings: dict[str, Counter[str]] = defaultdict(Counter)  # folded word -> lower-case spellings
        self.names: Counter[Name] = Counter()
        self.rejected: Counter[str] = Counter()
        self.not_people = {fold(x) for x in extra.get("not", [])}
        for full in extra.get("names", []):
            self.add(words(full))
        self.same = [[tuple(map(fold, words(n))) for n in group] for group in extra.get("same", [])]
        self.lone = [(re.compile(rx), fold(w), tuple(map(fold, words(n)))) for rx, w, n in extra.get("lone", [])]
        self.digits = set(extra.get("digits", []))
        for _, _, name in self.lone:
            if name not in self.names:
                self.names[name] += 1

    def add(self, ws: list[str]) -> None:
        self.names[tuple(map(fold, ws))] += 1
        for w in ws:
            if len(w) > 1:
                self.spellings[fold(w)][lower_tr(w)] += 1

    def collect(self, cell: str) -> None:
        for ws in segments(cell):
            text = fold(" ".join(ws))
            long = [w for w in ws if len(w) > 1]
            if text in self.not_people or NOT_A_PERSON.search(text) or not long or not 2 <= len(ws) <= 6:
                self.rejected[" ".join(ws)] += 1
            else:
                self.add(ws)

    # -- grouping

    def build(self) -> None:
        # "A B C D" written without a separator = the known people "A B" and "C D"
        for name in list(self.names):
            for i in range(2, len(name) - 1):
                if all(
                    any(o == p or (self._part(p, o) and o[-1] == p[-1]) for o in self.names if o != name)
                    for p in (name[:i], name[i:])
                ):
                    n = self.names.pop(name)
                    self.names[name[:i]] += n
                    self.names[name[i:]] += n
                    break
        names = sorted(self.names)
        self.word = Find()
        self.person = Find()
        full = [n for n in names if all(len(w) > 1 for w in n)]
        by_len: dict[int, list[Name]] = defaultdict(list)
        for n in full:
            by_len[len(n)].append(n)
        for group in by_len.values():  # one word differs by a typo
            for i, a in enumerate(group):
                for b in group[i + 1 :]:
                    diff = [(x, y) for x, y in zip(a, b, strict=True) if x != y]
                    if len(diff) != 1:
                        continue
                    x, y = diff[0]
                    short = min(len(x), len(y))
                    if short >= 5 and distance(x, y) <= (2 if short >= 7 else 1):
                        self.word.join(x, y)
                        self.person.join(a, b)
        for group in self.same:
            for other in group[1:]:
                self.person.join(group[0], other)
                if len(other) == len(group[0]):
                    for x, y in zip(group[0], other, strict=True):
                        self.word.join(x, y)
        joined: dict[str, Name] = {}
        self.glued: dict[str, tuple[Name, int, int]] = {}
        for n in sorted(full, key=len, reverse=True):  # "ay su örnekoğlu" / "aysu örnekoğlu"
            key = "".join(n)
            if key in joined and joined[key] != n:
                long = joined[key]
                self.person.join(long, n)
                for w in n:
                    for i in range(len(long)):
                        for j in range(i + 2, len(long) + 1):
                            if "".join(long[i:j]) == w:
                                self.glued[w] = (long, i, j)
            joined.setdefault(key, n)
        rep = {n: tuple(self.word.root(w) for w in n) for n in names}
        sets = {n: {w for w in rep[n] if len(w) > 1} for n in names}
        for a in names:  # a missing middle name or second surname
            for b in names if len(sets[a]) >= 2 else ():
                if a != b and (rep[a] == rep[b] or self._part(rep[a], rep[b])):
                    self.person.join(a, b)
        for a in names:  # "Ö. Örnekoğlu": only when one person fits
            if len(sets[a]) == 1:
                fits = [b for b in names if self._part(rep[a], rep[b]) and rep[b][-1].startswith(rep[a][-1])]
                if len({self.person.root(b) for b in fits}) == 1:
                    self.person.join(a, fits[0])
        self.rep = rep
        self.surnames = {rep[n][-1] for n in names if len(n[-1]) > 1 and n[-1] not in self.glued}
        self.members: dict[Name, list[Name]] = defaultdict(list)
        for n in names:
            self.members[self.person.root(n)].append(n)
        self.runs: dict[Name, Name] = {}
        for n in names:
            root = self.person.root(n)
            for i in range(len(n)):
                for j in range(i + 2, len(n) + 1):
                    self.runs.setdefault(n[i:j], root)
                for j in range(i + 2, len(n)):
                    if len(n[i]) > 1 and len(n[j]) > 1:
                        self.runs.setdefault((n[i], n[j]), root)
        self.longest = max(map(len, self.runs))

    @staticmethod
    def _part(a: Name, b: Name) -> bool:
        """Every word of ``a`` is in ``b``, in order, an initial standing for a word; at least one real word."""
        if len(a) > len(b) or a == b or len(a) < 2 or not any(len(w) > 1 and w in b for w in a):
            return False
        it = iter(b)
        return all(
            any(w == x or (len(w) == 1 and x.startswith(w)) or (len(x) == 1 and w[0] == x) for x in it) for w in a
        )

    # -- choosing

    def _rank(self, key: str, candidates: Iterable[str]) -> list[str]:
        return sorted(candidates, key=lambda c: hmac.new(self.salt, f"{key}\0{c}".encode(), hashlib.sha256).digest())

    def _usual(self, cluster: str) -> tuple[str, set[str]]:
        spell: Counter[str] = Counter()
        for w, c in self.spellings.items():
            if self.word.root(w) == cluster:
                spell.update(c)
        if not spell:
            return cluster, set()
        usual = max(spell, key=lambda s: (spell[s], sum(ch not in fold(ch) for ch in s), s))
        need = {
            usual[i]
            for s in spell
            if s != usual and len(s) == len(usual) and fold(s) == fold(usual)
            for i in range(len(s))
            if s[i] != usual[i]
        }
        return usual, need

    def choose(self) -> None:
        real = set(self.spellings) | {w for n in self.names for w in n}
        clusters = sorted({w for ws in self.rep.values() for w in ws if len(w) > 1})
        self.usual = {c: self._usual(c) for c in clusters}
        sur = [s.replace("I", "ı").replace("İ", "i").lower() for s in pool.SURNAMES if fold(s) not in real]
        giv = [lower_tr(s) for s in pool.GIVEN if fold(s) not in real]
        self.base: dict[tuple[Name | None, str], str] = {}
        used: list[str] = []

        def order(k: object) -> bytes:
            return hmac.new(self.salt, repr(k).encode(), hashlib.sha256).digest()

        for c in sorted(self.surnames, key=lambda c: (-len(self.usual[c][1]), order(c))):
            usual, need = self.usual[c]
            for slack in range(8):
                ok = [s for s in sur if abs(len(s) - len(usual)) <= max(1, slack) and (slack > 4 or need <= set(s[1:]))]
                hit = next((s for s in self._rank(c, ok) if all(distance(fold(s), u) >= 2 for u in used)), None)
                if hit:
                    break
            else:
                raise SystemExit("surname pool too small")
            self.base[None, c] = hit
            used.append(fold(hit))
        sharing: dict[str, set[Name]] = defaultdict(set)  # surname -> people
        given: dict[Name, set[str]] = defaultdict(set)
        for n, ws in self.rep.items():
            root = self.person.root(n)
            for w in ws:
                if w in self.surnames:
                    sharing[w].add(root)
                elif len(w) > 1:
                    given[root].add(w)
        for root in sorted(given, key=order):
            near = {o for s, people in sharing.items() if root in people for o in people} - {root}
            taken = [(w, self.base[o, w]) for o in near for w in given[o] if (o, w) in self.base]
            for w in sorted(given[root]):
                usual, need = self.usual[w]
                mine = {self.base[root, x] for x in given[root] if (root, x) in self.base}
                for slack in range(10):
                    ok = [
                        g
                        for g in giv
                        if abs(len(g) - len(usual)) <= max(1, slack)
                        and (slack > 5 or need <= set(g[1:]))
                        and g not in mine
                        and all(distance(fold(g), fold(t)) >= 2 for _, t in taken)
                        # the same first letter as a namesake only when it was so before ("A. Kaya" stays ambiguous)
                        and (slack > 7 or all((g[0] == t[0]) == (w[0] == o[0]) for o, t in taken))
                    ]
                    if ok:
                        break
                else:
                    raise SystemExit("given name pool too small")
                self.base[root, w] = self._rank(f"{root}{w}", ok)[0]
        self.output: Counter[str] = Counter()

    # -- replacing

    def _word(self, root: Name, raw: str) -> str | None:
        f = fold(raw)
        if f in self.glued:
            long, i, j = self.glued[f]
            return "".join(lower_tr(self._word(root, w) or w) for w in long[i:j])
        c = self.word.root(f)
        base = self.base.get((None, c)) or self.base.get((root, c))
        if base is None:
            return None
        usual, _ = self.usual[c]
        return mimic(usual, lower_tr(raw), base)

    def _initial(self, root: Name, key: Name, at: int, raw: str) -> str:
        """The first letter of the invented word the initial ``key[at]`` stands for in a fuller spelling."""
        for full in self.members[root]:
            it, found = iter(full), []
            for w in key:
                found.append(next((x for x in it if x == w or (len(w) == 1 and x.startswith(w))), None))
            if None not in found and len(found[at]) > 1:
                return (self._word(root, found[at]) or raw)[0]
        return self._rank(f"{root}{key[at]}", "abcdefghıklmnoprstuvyz")[0]

    def spans(self, text: str) -> list[tuple[int, int, str]]:
        """(start, end, new word) for every word of a known person in ``text``."""
        toks = [m for m in WORD.finditer(text) if not (m.start() and text[m.start() - 1] == "&")]
        keys = [fold(m.group()) for m in toks]
        out: list[tuple[int, int, str]] = []

        def put(m: re.Match[str], root: Name, key: Name, at: int, ascii_only: bool = False) -> None:
            raw = m.group()
            new = self._initial(root, key, at, raw) if len(raw) == 1 else self._word(root, raw)
            if new is None:
                return
            done = recase(fold(new) if ascii_only else new, raw)
            self.output[lower_tr(done)] += 1
            out.append((m.start(), m.end(), done))

        i = 0
        while i < len(toks):
            for j in range(min(len(toks), i + self.longest), i + 1, -1):
                root = self.runs.get(tuple(keys[i:j]))
                if root is not None and all(
                    JOIN.fullmatch(text, toks[k].end(), toks[k + 1].start()) for k in range(i, j - 1)
                ):
                    whole = text[toks[i].start() : toks[j - 1].end()]
                    login = whole.isascii() and "." in whole and " " not in whole  # "ayse.kaya@..."
                    for k in range(i, j):
                        put(toks[k], root, tuple(keys[i:j]), k - i, ascii_only=login)
                    i = j - 1
                    break
            i += 1
        hit = {s for s, _, _ in out}
        for rx, w, name in self.lone:
            if any(k == w for k in keys) and rx.search(text):
                for m, k in zip(toks, keys, strict=True):
                    if k == w and m.start() not in hit:
                        around = text[max(0, m.start() - 1) : m.start()] + text[m.end() : m.end() + 1]
                        login = m.group().isascii() and m.group().islower() and bool(set(around) & set('@._?"`/'))
                        put(m, self.person.root(name), (k,), 0, ascii_only=login)
                        hit.add(m.start())
        if out and self.digits:
            for m in re.finditer(r"(?<!\d)\d{4}(?!\d)", text):
                if m.group() in self.digits:
                    n = int.from_bytes(hmac.new(self.salt, m.group().encode(), hashlib.sha256).digest()[:4], "big")
                    out.append((m.start(), m.end(), str(1000 + n % 9000)))
        return sorted(out)

    def replace(self, text: str) -> str:
        for s, e, new in reversed(self.spans(text)):
            text = text[:s] + new + text[e:]
        return text


# ------------------------------------------------------------------------------------------------ files

_GROUP = re.compile(r"<(si|text)>.*?</\1>", re.S)
_T = re.compile(r"(<t(?: [^>]*)?>)([^<]*)(</t>)")
_VALUE = re.compile(r'(?<=>)[^<]+(?=<)|(?<=")[^"<>]+(?=")')


def edit_group(xml: str, people: People) -> str:
    """One shared string or comment; a name may run across rich-text runs, so they are read as one text."""
    ts = list(_T.finditer(xml))
    text = "".join(t.group(2) for t in ts)
    spans = people.spans(text)
    if not spans:
        return xml
    pieces, at = [], 0
    for t in ts:
        lo, hi = at, at + len(t.group(2))
        piece, last = "", lo
        for s, e, new in spans:
            if e <= lo or s >= hi:
                continue
            piece += text[last : max(s, lo)] + (new if s >= lo else "")
            last = min(e, hi)
        pieces.append(piece + text[last:hi])
        at = hi
    it = iter(pieces)
    return _T.sub(lambda m: m.group(1) + next(it) + m.group(3), xml)


def edit_part(name: str, data: bytes, people: People) -> bytes:
    if not name.endswith((".xml", ".rels", ".vml")) or name.endswith(("styles.xml", "calcChain.xml")):
        return data
    xml = data.decode("utf-8")
    grouped = name.endswith("sharedStrings.xml") or "/comments" in name
    if grouped:
        xml = _GROUP.sub(lambda m: edit_group(m.group(), people), xml)
        if "/comments" not in name:
            return xml.encode("utf-8")
        head, sep, tail = xml.partition("<commentList>")
        return (_VALUE.sub(lambda m: people.replace(m.group()), head) + sep + tail).encode("utf-8")
    return _VALUE.sub(lambda m: people.replace(m.group()) if WORD.search(m.group()) else m.group(), xml).encode("utf-8")


def edit_zip(path: Path, people: People, write: bool) -> bool:
    with zipfile.ZipFile(path) as z:
        parts = [(i, z.read(i)) for i in z.infolist()]
    new = [(i, edit_part(i.filename, d, people)) for i, d in parts]
    if all(a[1] == b[1] for a, b in zip(parts, new, strict=True)):
        return False
    if write:
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
            for info, d in new:
                z.writestr(info, d, compress_type=info.compress_type, compresslevel=9)
    return True


def edit_text(path: Path, people: People, write: bool) -> bool:
    raw = path.read_bytes().decode("utf-8")
    text = raw
    if path.suffix == ".json" and re.search(r"\\u0[01]", raw):
        # decode, edit, encode one string at a time, so the layout of the file stays
        def one(m: re.Match[str]) -> str:
            value = json.loads(m.group())
            done = people.replace(value)
            return m.group() if done == value else json.dumps(done)

        text = re.sub(r'"(?:[^"\\\n]|\\.)*"', one, raw)
    else:
        text = edit_plain(raw, people)
    if text != raw and write:
        path.write_bytes(text.encode("utf-8"))
    return text != raw


def edit_plain(raw: str, people: People) -> str:
    """Source text: ``\\n`` in a literal is a separator, not the letter n in front of a word."""
    guarded = re.sub(r"\\([nrt])", lambda m: "\ue000" + chr(0xE001 + "nrt".index(m.group(1))), raw)
    done = people.replace(guarded)
    return re.sub("\ue000([\ue001-\ue003])", lambda m: "\\" + "nrt"[ord(m.group(1)) - 0xE001], done)


def read_cells(folder: Path) -> Iterator[str]:
    import warnings

    import openpyxl

    warnings.filterwarnings("ignore", category=UserWarning, module="openpyxl")
    for file, cols in NAME_COLUMNS.items():
        wb = openpyxl.load_workbook(folder / file, read_only=True, data_only=True)
        for row in wb.worksheets[0].iter_rows(min_row=2, max_col=max(cols) + 1, values_only=True):
            yield from (str(row[c]) for c in cols if c < len(row) and row[c] is not None)
        wb.close()


def load_people(folder: Path, salt: bytes, extra: dict) -> People:
    people = People(salt, extra)
    for cell in read_cells(folder):
        people.collect(cell)
    people.build()
    people.choose()
    return people


def review(people: People, folder: Path) -> Iterator[str]:
    """Texts for a person to read, outside the repository: what was not taken as a name, and what is left over."""
    yield "== instructor cells not read as people"
    yield from sorted(people.rejected)
    yield "== people (one line each)"
    for members in sorted(people.members.values()):
        yield " | ".join(" ".join(n) for n in members)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    ap.add_argument("--salt-file", type=Path, required=True)
    ap.add_argument("--extra", type=Path)
    ap.add_argument("--review", type=Path)
    ap.add_argument("--source", type=Path, default=FIXTURES, help="folder with the workbooks to read the people from")
    ap.add_argument("--text", type=Path, nargs="*", default=[])
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args(argv)
    for p in filter(None, (a.salt_file, a.extra, a.review)):
        if p.resolve().is_relative_to(ROOT):
            ap.error(f"{p.name} must stay outside the repository")
    if not a.salt_file.exists():
        a.salt_file.write_text(secrets.token_hex(32), encoding="ascii")
        a.salt_file.chmod(0o600)
    words_file = FIXTURES / "invented_names.json"
    if not a.text and words_file.exists() and a.source.resolve() == FIXTURES.resolve():
        ap.error("the fixtures already carry invented names; give the untouched workbooks with --source")
    extra = json.loads(a.extra.read_text(encoding="utf-8")) if a.extra else {}
    people = load_people(a.source, a.salt_file.read_text(encoding="ascii").strip().encode(), extra)
    if a.review:
        a.review.write_text("\n".join(review(people, a.source)) + "\n", encoding="utf-8")
    changed = [] if a.text else [p for p in sorted(FIXTURES.glob("*.xlsx")) if edit_zip(p, people, not a.dry_run)]
    texts = sum(edit_text(p, people, not a.dry_run) for p in a.text)
    if changed and not a.dry_run:
        listed = sorted(w for w in people.output if len(w) > 1)
        words_file.write_text(json.dumps({"words": listed}, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    print(
        f"people {len(people.members)}, spellings {len(people.names)}, surnames {len(people.surnames)}, "
        f"workbooks changed {len(changed)}, text files changed {texts}, words written {sum(people.output.values())}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
