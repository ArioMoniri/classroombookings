"""Which names do the committed fixtures carry?  Used by ``test_fixture_names_guard.py``.

The staff names in the workbooks are invented (``scripts/privacy/pseudonymise_fixtures.py``).  The guard is an
allow-list: every word at a place where a person is written must be one of the invented words of
``fixtures/invented_names.json`` or a word of the short :data:`OTHER_WORDS` list.  The invented words were chosen so
that none of them is a word of a replaced name, so a name that comes back is outside the list.  This was preferred to
salted hashes of the replaced names: the salt would have to be public too, and anyone with a staff list could then
test each name against the hashes, however slow the hash is.  The allow-list says nothing about the real people.
"""

from __future__ import annotations

import csv
import html
import json
import re
import unicodedata
import zipfile
from collections.abc import Iterable, Iterator
from pathlib import Path

FIXTURES = Path(__file__).resolve().parent / "fixtures"
#: workbook -> instructor columns of the first sheet
NAME_COLUMNS = {
    "bahar_derslik_planlama_listesi_v5.xlsx": ("S", "T"),
    "guz_derslik_planlama_2026_2027_v2.xlsx": ("S", "T"),
    "final_planlama_listesi_2026_v2.xlsx": ("G",),
}
TITLES = frozenset(
    "prof doc dr ogr ogretim uyesi uyeleri uye gor ars uzm egt okt ecz yrd asst assoc uy egit psk gr go ogt org tek og "
    "doktor gorevlisi egitmen der".split()
)
#: words at those places that name no person: units, delivery modes, pasted notes, two companies
OTHER_WORDS = frozenset(
    """abd afc akademik alabilecegi anabilim anabilimdali anlatan ans asenkron bas belirlenecek bertas beslenme bilgi
    bilisim biyofizik blokta bol bolumu bolumunun bu daha dali danismanlari ders derslek dersler dersligin diger dis
    diller diyetetik doktora doneminde ediyor egitim eklenmistir etmeksizin evet fark fizyoloji gerekli giris
    guncellemesi haftalik hibrit hoca hocamiz icin is konu koordinatoru lutfen mufredat not odasi ogrencilerin olmasini
    online ortak pogram rektorluk san sayisi sekilde sinif sirasinda sonlandirma sonra stratejik talep tanimlanmalidir
    tanimlayiniz tekmer teknik teknolojileri tibbi tic tum uzaktan uzem ve vermesi yabanci yapilacak yaz yetkilerini
    yili yok yoklama yuz yuze zumresi cozumleri""".split()
)
WORD = re.compile(r"(?:Dr|Prof|Doç|Gör)(?=[A-ZÇĞİÖŞÜ][a-zçğıöşü])|[^\W\d_]+")
_TITLED = re.compile(
    r"(?:\b(?:Prof|Do[çc]|Dr|[ÖO][ğg]r|G[öo]r|Ar[şs]|Uzm|Psk|PROF|DOÇ|DR|ÖĞR|GÖR|ARŞ|UZM)\.\s*"
    r"|(?:Üyesi|ÜYESİ|Gör(?:evlisi)?)\s+)((?:[A-ZÇĞİÖŞÜ][^\W\d_]*[.\s]{0,2}){1,5})"
)
_HOCA = re.compile(r"([A-ZÇĞİÖŞÜ][^\W\d_]+)\s+(?:Hoca|HOCA|Bey|BEY|Han[ıi]m|HANIM)(?!l)")


def fold(s: str) -> str:
    """Case, Turkish letters and accents removed (``PINARLI`` = ``Pınarlı``)."""
    s = unicodedata.normalize("NFD", s.replace("I", "i").replace("İ", "i").replace("ı", "i").lower())
    return "".join(c for c in s if not unicodedata.combining(c))


def invented_words() -> frozenset[str]:
    words = json.loads((FIXTURES / "invented_names.json").read_text(encoding="utf-8"))["words"]
    return frozenset(fold(w) for w in words)


def unknown_words(cells: Iterable[str], known: frozenset[str]) -> set[str]:
    """The words of ``cells`` that are neither an invented name word, a title, an initial nor a listed other word."""
    return {
        w
        for cell in cells
        for w in map(fold, WORD.findall(cell))
        if len(w) > 1 and w not in known and w not in TITLES and w not in OTHER_WORDS
    }


def _runs(xml: str) -> str:
    return html.unescape("".join(re.findall(r"<t(?: [^>]*)?>([^<]*)</t>", xml)))


def shared_strings(book: zipfile.ZipFile) -> list[str]:
    if "xl/sharedStrings.xml" not in book.namelist():
        return []
    xml = book.read("xl/sharedStrings.xml").decode("utf-8")
    return [_runs(m) for m in re.findall(r"<si>(.*?)</si>|<si/>", xml, re.S)]


def column_cells(path: Path, columns: tuple[str, ...]) -> Iterator[str]:
    """Texts of ``columns`` in the first sheet, header row left out."""
    with zipfile.ZipFile(path) as book:
        strings = shared_strings(book)
        xml = book.read("xl/worksheets/sheet1.xml").decode("utf-8")
    for ref, row, attrs, body in re.findall(r'<c r="([A-Z]+)(\d+)"([^>]*?)(?:/>|>(.*?)</c>)', xml, re.S):
        if ref not in columns or row == "1" or not body:
            continue
        value = re.search(r"<v>([^<]*)</v>", body)
        if 't="s"' in attrs and value:
            yield strings[int(value.group(1))]
        else:
            yield _runs(body) or html.unescape(value.group(1) if value else "")


def workbook_people(path: Path) -> tuple[set[str], list[str]]:
    """(comment authors and document owners, every text of the workbook: cells, comments)."""
    owners: set[str] = set()
    texts: list[str] = []
    with zipfile.ZipFile(path) as book:
        texts += shared_strings(book)
        for name in book.namelist():
            if not name.endswith(".xml"):
                continue
            xml = book.read(name).decode("utf-8")
            if "comments" in name.lower():
                owners.update(re.findall(r"<author>([^<]*)</author>", xml))
                texts += [_runs(m) for m in re.findall(r"<text>(.*?)</text>", xml, re.S)]
            elif name == "docProps/core.xml":
                owners.update(re.findall(r"<(?:dc:creator|cp:lastModifiedBy)>([^<]*)<", xml))
            elif name.startswith("xl/worksheets/"):
                texts += [_runs(m) for m in re.findall(r"<is>(.*?)</is>", xml, re.S)]
    return {html.unescape(o) for o in owners}, texts


def named_in(text: str) -> list[str]:
    """What stands after an academic title or before "Hoca" / "Bey" / "Hanım" in a free text."""
    return _TITLED.findall(text) + _HOCA.findall(text)


def file_text(path: Path) -> list[str]:
    """Every text of a csv, docx or pdf fixture."""
    if path.suffix == ".csv":
        with path.open(encoding="utf-8-sig", newline="") as fh:
            return [c for row in csv.reader(fh) for c in row]
    if path.suffix == ".docx":
        with zipfile.ZipFile(path) as doc:
            xml = doc.read("word/document.xml").decode("utf-8")
        return [html.unescape("".join(re.findall(r"<w:t[^>]*>([^<]*)</w:t>", p))) for p in xml.split("</w:p>")]
    import pdfplumber

    with pdfplumber.open(path) as pdf:
        return [c for page in pdf.pages for t in page.extract_tables() for row in t for c in row if c]
