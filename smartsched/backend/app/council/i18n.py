"""Turkish for the council's own messages (T-R1-23): step and file messages, review titles, findings, the phase.

The council writes its messages in English (they are also log and audit text). This module is the TR/EN pair
catalogue: an ordered list of ``(English pattern, Turkish template)``; :func:`localize` gives a reader the Turkish
line for every English one it knows (``lang="tr"``) and leaves the rest as it is. A pattern's named groups go into
the template; a group whose name ends in ``_m`` is itself a council message and is localized again.

The API localizes at the boundary (``GET /council/jobs/{id}``, its events and ``/review``, by ``?lang=`` or the
job's language), so the stored text stays English and old jobs read in Turkish too. Numbers keep their digits,
file, sheet and column names stay as written, and percentages read ``%96``.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any

from app.council.read_note import NO_HOLIDAY, NOTHING_IN_CALENDAR, NOTHING_IN_FILE

#: the registry's format labels (app/council/formats_*.py) for a Turkish reader
LABEL_TR: dict[str, str] = {
    "Excel workbook": "Excel çalışma kitabı",
    "Word document": "Word belgesi",
    "PDF": "PDF",
    "image": "bir görsel",
    "CSV / TSV": "CSV / TSV",
    "OpenDocument spreadsheet": "OpenDocument tablosu",
    "Excel 97-2003 workbook": "Excel 97-2003 çalışma kitabı",
    "iCalendar": "iCalendar takvimi",
    "e-mail": "bir e-posta",
    "XML": "XML",
    "web page": "bir web sayfası",
    "JSON": "JSON",
    "plain text": "düz metin",
}
#: the record types and entity names in counts and messages
ENTITY_TR = {
    "meeting": "ders",
    "meetings": "ders",
    "exam": "sınav",
    "exams": "sınav",
    "room": "derslik",
    "rooms": "derslik",
    "booking": "rezervasyon",
    "bookings": "rezervasyon",
    "course": "ders",
    "courses": "ders",
    "staff": "personel",
    "instructor": "öğretim elemanı",
    "instructors": "öğretim elemanı",
    "calendar": "takvim",
    "constraint": "kural",
    "record": "kayıt",
    "records": "kayıt",
    "entity": "kayıt",
}
SHAPE_TR = {
    "planning-list": "planlama listesi",
    "weekly-grid": "haftalık program tablosu",
    "room-master": "derslik listesi",
    "exam-list": "sınav listesi",
    "crbs-legacy": "eski rezervasyon dışa aktarımı",
}
_PAGE_LIMIT_TR = {"rows": "satır", "columns": "sütun", "table cells": "hücre", "elements": "öge"}
SEVERITY_TR = {"error": "hata", "warning": "uyarı", "info": "bilgi"}

#: how the encodings and delimiters of a delimited text file are named on the file row (T-R1-26)
ENCODING_NAME: dict[str, str] = {
    "cp1254": "Windows-1254",
    "utf-8": "UTF-8",
    "utf-8-sig": "UTF-8 (BOM)",
    "utf-16": "UTF-16",
    "latin-1": "ISO-8859-1",
    "text": "metin",
}
DELIMITER_CHAR: dict[str, str] = {"semicolon": ";", "comma": ",", "tab": "sekme", "pipe": "|"}
GRID_TR: dict[str, str] = {
    "timetable-grid": "program tablosundan",
    "timetable-grid (= default 18-period grid)": "program tablosundan (varsayılan 18 ders saati)",
    "default-18": "varsayılan 18 ders saati",
    "inferred": "derslerin saatlerinden çıkarıldı",
}
PRECHECK_TR: dict[str, str] = {
    "fixed_conflict": "sabit dersler çakışıyor",
    "trusted_lock_capacity": "kilitli dersin dersliği küçük",
    "locked_overlap": "kilitli dersler çakışıyor",
    "pigeonhole": "yeterli derslik ya da saat yok",
    "no_room": "uygun derslik yok",
    "bad_time": "gün ya da saat çizelgede yok",
    "no_time": "uygun saat yok",
    "out_of_horizon": "haftaları planlanan dönemin dışında",
    "all_blocked": "uygun derslikler dolu",
    "input_conflict": "listedeki sabit dersler çakışıyor",
    "trusted_lock_tags": "kilitli dersin dersliğinde istenen özellik yok",
    "lock_accessibility": "kilitli derslik erişilebilir değil",
    "locked_ineligible": "kilitli derslik derse uygun değil",
    "locked_blocked": "kilitli ders dolu bir saatte",
}
DAY_TR = ("Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar")
TERM_KIND_TR: dict[str, str] = {"REGULAR": "normal dönem", "SUMMER": "yaz okulu", "FINAL": "final", "BUT": "bütünleme"}
#: the sheet types of the "Sayfa türü" question (app/council/structure.py KINDS): name, Turkish and English; the
#: question itself is a whole sentence per type, because the Turkish question word follows the vowel of the name (#441)
SHEET_KINDS: dict[str, tuple[str, str]] = {
    "room_list": ("Derslik listesi", "Room list"),
    "request_list": ("Ders / talep listesi", "Course / request list"),
    "exam_list": ("Sınav listesi", "Exam list"),
    "timetable_grid": ("Haftalık program tablosu", "Weekly timetable"),
    "calendar": ("Takvim / tatiller", "Calendar / holidays"),
    "staff_list": ("Personel listesi", "Staff list"),
    "rules": ("Tercihler / kurallar", "Preferences / rules"),
    "other": ("Başka bir tablo", "Another table"),
}
SHEET_QUESTIONS: dict[str, tuple[str, str]] = {
    "room_list": ("bu bir derslik listesi mi?", "is this a room list?"),
    "request_list": ("bu bir ders / talep listesi mi?", "is this a course / request list?"),
    "exam_list": ("bu bir sınav listesi mi?", "is this an exam list?"),
    "timetable_grid": ("bu bir haftalık program tablosu mu?", "is this a weekly timetable?"),
    "calendar": ("bu bir akademik takvim mi?", "is this an academic calendar?"),
    "staff_list": ("bu bir personel listesi mi?", "is this a staff list?"),
    "rules": ("bu sayfa tercih ya da kural mı içeriyor?", "does this sheet hold preferences or rules?"),
    "other": (
        "bu sayfanın türü anlaşılamadı. Türünü seçin.",
        "the type of this sheet was not recognised. Choose its type.",
    ),
}
#: the fields a column can be read as (app/council/lexicon.py FIELDS): name, Turkish and English
FIELD_NAMES: dict[str, tuple[str, str]] = {
    "": ("Kullanılmıyor", "Not used"),
    "course_code": ("Ders kodu", "Course code"),
    "course_name": ("Ders adı", "Course name"),
    "section": ("Şube", "Section"),
    "program": ("Bölüm / program", "Department / programme"),
    "faculty": ("Fakülte", "Faculty"),
    "class_year": ("Sınıf", "Year of study"),
    "semester": ("Yarıyıl", "Semester"),
    "enrolment": ("Öğrenci sayısı", "Number of students"),
    "day": ("Gün", "Day"),
    "start_time": ("Başlangıç saati", "Start time"),
    "end_time": ("Bitiş saati", "End time"),
    "time_range": ("Saat aralığı", "Time range"),
    "room_request": ("Derslik talebi", "Room request"),
    "room": ("Derslik", "Room"),
    "instructor": ("Öğretim elemanı", "Instructor"),
    "instructor2": ("2. öğretim elemanı", "2nd instructor"),
    "mode": ("Öğretim şekli", "Teaching mode"),
    "weeks": ("Haftalar", "Weeks"),
    "notes": ("Açıklama", "Notes"),
    "date": ("Tarih", "Date"),
    "duration": ("Süre", "Duration"),
    "capacity": ("Kapasite", "Capacity"),
    "exam_capacity": ("Sınav kapasitesi", "Exam capacity"),
    "building": ("Bina", "Building"),
    "floor": ("Kat", "Floor"),
    "room_type": ("Derslik türü", "Room type"),
    "person_name": ("Ad soyad", "Full name"),
    "email": ("E-posta", "E-mail"),
    "title": ("Unvan", "Academic title"),
    "label": ("Etkinlik / tatil adı", "Event / holiday name"),
    "start_date": ("Başlangıç tarihi", "Start date"),
    "end_date": ("Bitiş tarihi", "End date"),
}
TERM_KIND_EN: dict[str, str] = {
    "REGULAR": "regular term",
    "SUMMER": "summer school",
    "FINAL": "finals",
    "BUT": "resits",
}

_TERM_KINDS = {**TERM_KIND_TR, **{en: TERM_KIND_TR[k] for k, en in TERM_KIND_EN.items()}}


def option_labels(names: dict[str, tuple[str, str]]) -> dict[str, dict[str, str]]:
    """``{code: {tr, en}}`` of a question's answers, for the select on the review screen."""
    return {code: {"tr": tr, "en": en} for code, (tr, en) in names.items()}


def field_name(field: str | None, lang: str) -> str:
    """A column's field in words (a field of an older version keeps its code)."""
    tr, en = FIELD_NAMES.get(field or "", (str(field), str(field)))
    return tr if lang == "tr" else en


def column_titles(column: str, field: str | None, remembered: str | None = None) -> dict[str, str]:
    """The question about one column, ``title`` (English) and ``title_tr``. ``column``: "<file> / <sheet>: '<header>'";
    ``remembered``: what an earlier review answered ("" = not used)."""
    tr, en = f"{column} sütunu → {field_name(field, 'tr')}?", f"{column} column → {field_name(field, 'en')}?"
    if remembered is not None:
        tr += f" (hatırlanan: {field_name(remembered, 'tr')})"
        en += f" (remembered: {field_name(remembered, 'en')})"
    return {"title": en, "title_tr": tr}


def _ent(word: str) -> str:
    return ENTITY_TR.get(word.strip().lower(), word)


Rule = tuple[re.Pattern[str], str | Callable[[re.Match[str]], str]]
_RULES: list[Rule] = []


def _r(pattern: str, tr: str | Callable[[re.Match[str]], str]) -> None:
    _RULES.append((re.compile(pattern, re.S), tr))


# --- intake / render ---------------------------------------------------------------------------------------
_r(
    r"AI is off: this file was not read \(no table the server can read\)",
    "YZ kapalı, okunmadı (sunucunun okuyabileceği tablo yok)",
)
_r(
    r"needs the AI model to read \(image/scan\)",
    "Okunmadı: bu dosyada okunabilir metin yok (taranmış belge ya da görsel olabilir); okumak için yapay zekâ "
    "modeli gerekir",
)
_r(
    r"the PDF has no text layer \(scanned\?\); it can only be read by the AI model",
    "Bu PDF'de okunabilir metin yok (taranmış belge olabilir); yalnız yapay zekâ modeli okuyabilir",
)
_r(
    r"read as (?P<enc>[\w-]+), (?P<d>\w+)-separated \((?P<how>.*)\)",
    lambda m: (
        f"{m['enc'] == 'text' and 'Metin' or 'CSV'} · {ENCODING_NAME.get(m['enc'], m['enc'])} · "
        f"{DELIMITER_CHAR.get(m['d'], m['d'])}"
    ),
)
_r(r"(?P<n>\d+) ruled table\(s\) read with pdfplumber", "PDF'deki {n} çizgili tablo okundu")
_r(r"ruled-table reader skipped: (?P<e>\w+)", "çizgili tablo okunamadı ({e})")
_r(r"only the first (?P<n>\d+) rows were read", "yalnız ilk {n} satır okundu")
_r(r"sheet '(?P<s>.*)': only the first (?P<n>\d+) rows were read", "'{s}' sayfası: yalnız ilk {n} satır okundu")
_r(r"sheet '(?P<s>.*)': columns after (?P<n>\d+) were not read", "'{s}' sayfası: {n}. sütundan sonrası okunmadı")
_r(
    r"(?P<n>\d+) attachment\(s\) are read as files of this job: (?P<f>.*)",
    "{n} ek bu işin dosyaları olarak okunuyor: {f}",
)
_r(r"only the first (?P<n>\d+) of (?P<t>\d+) attachments were read", "{t} ekin yalnız ilk {n} tanesi okundu")
_r(
    r"only the Subject and Date headers were kept \(sender and recipients are not read\)",
    "Yalnız Konu ve Tarih başlıkları alındı (gönderen ve alıcılar okunmadı)",
)
_r(r"could not be read", "okunamadı")
_r(
    r"this file has no machine-readable text \(image or scan\); reading it needs the AI model \((?P<why_m>.*)\)",
    "Bu dosyada okunabilir metin yok (görsel ya da taranmış belge olabilir); okumak için yapay zekâ modeli "
    "gerekir ({why_m})",
)
_r(r"AI vision is off \(Settings > AI\)", "görsel okuma kapalı (Ayarlar › Yapay zekâ)")
_r(
    r"AI disabled for the council \(COUNCIL_AI=false or ai=false\); deterministic path only",
    "Bu iş için yapay zekâ kapalı; yalnız kural tabanlı okuma",
)
_r(
    r"AI is off for the council \(an administrator has not allowed sending file content to Claude under "
    r"Settings > AI\); deterministic path only",
    "Yapay zekâ kapalı (yönetici, dosya içeriğinin gönderilmesine Ayarlar › Yapay zekâ altında izin vermedi); yalnız "
    "kural tabanlı okuma",
)
_r(
    r"no Anthropic API key configured: deterministic path only \(heuristic mapping \+ importers\)",
    "Yapay zekâ anahtarı tanımlı değil; yalnız kural tabanlı okuma",
)
_r(r"(?P<n>\d+) columns are formatted, (?P<m>\d+) are used", "{n} biçimli sütun, {m} kullanılan")
_r(
    r"a CSV board has no fill colours or cell comments; if yours uses them, upload the \.xlsx file",
    "CSV çizelgesinde hücre rengi ve açıklama bulunmaz; sizinkinde varsa .xlsx dosyasını yükleyin",
)
_MARKS_TR = {
    "fill colours and cell comments": "hücre renkleri ve açıklamaları",
    "fill colours": "hücre renkleri",
    "cell comments": "hücre açıklamaları",
}
_r(
    r"the (?P<m>fill colours and cell comments|fill colours|cell comments) of this board were not read; upload it as "
    r"\.xlsx to keep them",
    lambda m: f"Bu çizelgenin {_MARKS_TR[m['m']]} okunmadı; korumak için .xlsx olarak yükleyin",
)
_r(
    r"sheet '(?P<s>.*)' is hidden in the workbook; it was read anyway",
    "'{s}' sayfası çalışma kitabında gizli; yine de okundu",
)
_r(
    r"known shape '(?P<shape>[\w-]+)': the existing importer reads this file \(deterministic fast path\)",
    lambda m: (
        f"Bilinen biçim ({SHAPE_TR.get(m['shape'], m['shape'])}): dosyayı mevcut aktarıcı okur "
        "(kural tabanlı hızlı yol)"
    ),
)
_r(
    r"read by the (?P<shape>[\w-]+) importer's parser: (?P<n>\d+) records",
    lambda m: f"{SHAPE_TR.get(m['shape'], m['shape'])} aktarıcısı okudu: {m['n']} kayıt",
)
_r(r"(?P<n>\d+) records", "{n} kayıt")
_r(r"Same person\?", "Aynı kişi mi?")
_r(
    r"free text without tables; record extraction from prose needs the AI model \((?P<why_m>.*)\)",
    "Tablosuz serbest metin; metinden kayıt çıkarmak için yapay zekâ modeli gerekir ({why_m})",
)
_r(r"(?P<agent>\w+) timed out after (?P<s>\d+)s", "{agent} adımı {s} sn içinde bitmedi")
_r(r"vision transcription failed: (?P<e>.*)", "görsel okuma başarısız: {e}")
_r(r"free-text extraction failed: (?P<e>.*)", "serbest metinden çıkarma başarısız: {e}")
_r(
    r"token budget exhausted \((?P<a>\d+) >= (?P<b>\d+)\); heuristic result kept",
    "token bütçesi doldu ({a} ≥ {b}); kural tabanlı sonuç kaldı",
)
# --- upload refusals (app/council/formats.py precheck) ------------------------------------------------------
_r(
    r"the name ends in (?P<ext>\.\w+) \((?P<named>[^)]+)\) but the content is an? (?P<real>.+); rename it to its real "
    r"type or upload the .+ itself",
    lambda m: (
        f"Dosyanın adı {m['ext']} ile bitiyor ({LABEL_TR.get(m['named'], m['named'])}), ama içeriği "
        f"{LABEL_TR.get(m['real'], m['real'])}; adını gerçek türüne göre düzeltin ya da asıl tabloyu yükleyin"
    ),
)
_r(r"the file is empty", "dosya boş")
_r(
    r"this file is a web page saved with an Excel name; its tables were read",
    "Bu dosya, Excel adıyla kaydedilmiş bir web sayfası; içindeki tablolar okundu",
)
_r(
    r"the web page has no table to read; .*",
    "web sayfasında okunacak tablo yok; sayfayı Excel kaydettiyse çalışma sayfaları yanındaki klasördedir: çalışma "
    "kitabını .xlsx olarak kaydedin",
)
_r(r"the web page is damaged and cannot be read", "web sayfası bozuk, okunamıyor")
_r(r"web page files may be at most (?P<n>\d+) MiB.*", "web sayfası dosyaları en çok {n} MB olabilir")
_r(
    r"(?:a table of )?the web page has more than (?P<n>\d+) (?P<what>rows|columns|table cells|elements)",
    lambda m: f"web sayfası çok büyük: en çok {m['n']} {_PAGE_LIMIT_TR[m['what']]} okunur",
)
_r(r"the web page nests tables deeper than (?P<n>\d+)", "web sayfasında {n} kattan çok iç içe tablo var; okunamıyor")
_r(r"unsupported file type '(?P<e>[^']*)' \((?P<f>\w+)\)", "desteklenmeyen dosya türü '{e}' ({f})")
# --- cross-file steps --------------------------------------------------------------------------------------
_r(
    r"(?P<r>\d+) rooms, (?P<c>\d+) courses, (?P<d>\d+) duplicate records, (?P<m>\d+) merge suggestions",
    "{r} derslik, {c} ders, {d} yinelenen kayıt, {m} birleştirme önerisi",
)
_r(
    r"(?P<n>\d+) term group\(s\); period grid: (?P<src>.*)",
    lambda m: f"{m['n']} dönem grubu; ders saati çizelgesi: {GRID_TR.get(m['src'], m['src'])}",
)
_r(r"(?P<n>\d+) finding\(s\)", "{n} bulgu")
_r(r"model judge skipped: (?P<why_m>.*)", "model denetimi atlandı: {why_m}")
_r(r"judge failed: (?P<e>.*)", "model denetimi başarısız: {e}")
_r(
    r"(?P<n>\d+) rule-like text\(s\) found; turning them into constraints needs the AI model.*",
    "{n} kural benzeri metin bulundu; bunları kurala çevirmek için yapay zekâ modeli gerekir",
)
_r(
    r"rule miner model call failed \((?P<e>.*)\); texts kept for review",
    "kural madencisi çağrısı başarısız ({e}); metinler incelemeye kaldı",
)
_r(r"only the first (?P<n>\d+) parts of the rule text were analysed", "kural metninin yalnız ilk {n} parçası incelendi")
# --- the job's phase ---------------------------------------------------------------------------------------
_r(r"file (?P<i>\d+)/(?P<n>\d+): (?P<f>.*)", "dosya {i}/{n}: {f}")
_r(r"queued", "sırada")
_r(r"starting", "başlıyor")
_r(r"cross-file: reconcile, plan, rules, critic", "tüm dosyalar: eşleştirme, dönem planı, kurallar, denetim")
_r(r"re-reading (?P<n>\d+) file\(s\) with the reviewed mapping", "{n} dosya, onaylanan eşlemeyle yeniden okunuyor")
# --- critic findings ---------------------------------------------------------------------------------------
_r(r"(?P<n>\d+) request\(s\) end before they start", "{n} talebin bitişi başlangıcından önce")
_r(
    r"room (?P<code>.+?) is assigned (?P<n>\d+) time\(s\) but no room list or timetable header defines it",
    "{code} dersliği {n} kez atanmış, ama hiçbir derslik listesinde ya da program başlığında yok",
)
_r(
    r"(?P<n>\d+) request\(s\) have more students than seats in their assigned room\(s\); e\.g\. (?P<ex>.*)",
    lambda m: (
        f"{m['n']} talebin öğrenci sayısı atanan dersliklerin kapasitesini aşıyor; örnek: "
        + re.sub(r"(\d+) students, (\d+) seats in", r"\1 öğrenci, \2 koltuk:", m["ex"])
    ),
)
_r(
    r"solver pre-check \((?P<code>[\w:]+)\): (?P<n>\d+) finding\(s\); e\.g\. .*",
    lambda m: f"Çözücü ön denetimi ({PRECHECK_TR.get(m['code'], m['code'])}): {m['n']} bulgu",
)
_CLASH = re.compile(r"(?P<room>[^;]+?) day (?P<d>[1-7]): (?P<a>[^;]+?) vs (?P<b>[^;]+)")
_r(
    r"(?P<n>\d+) pair\(s\) of requests hold the same room at overlapping times in the source files; e\.g\. (?P<ex>.*)",
    lambda m: (
        f"Kaynak dosyalarda {m['n']} ders çifti aynı derslikte aynı saatlere yazılmış; örnek: "
        + _CLASH.sub(lambda c: f"{c['room']} {DAY_TR[int(c['d']) - 1]}: {c['a']} ile {c['b']}", m["ex"])
    ),
)
_r(r"(?P<n>\d+) exam\(s\) are on a Saturday or Sunday", "{n} sınav cumartesi ya da pazar gününde")
_r(
    r"room (?P<room>.+?): room lists disagree on capacity \[(?P<v>[^\]]*)\]; using (?P<c>\d+)",
    "{room} dersliğinin kapasitesi derslik listelerinde farklı yazılmış ({v}); {c} alındı",
)
_r(
    r"the model judge found (?P<n>\d+) of (?P<t>\d+) sampled records disagreeing with their source row "
    r"\(e\.g\. \w+: (?P<why>.*)\)",
    "model denetimi, bakılan {t} kayıttan {n} tanesinin dosyadaki satırıyla uyuşmadığını buldu (örnek: {why})",
)
_r(r"solver static check could not run \((?P<e>\w+)\)", "çözücü ön denetimi çalışamadı ({e})")
# --- importer notes (stored on the request rows; app/importers/normalize.py) --------------------------------
_r(
    r"time (?P<a>\d\d:\d\d)-(?P<b>\d\d:\d\d) snapped to P(?P<p>\d+)-P(?P<q>\d+) \((?P<c>\d\d:\d\d)-(?P<d>\d\d:\d\d)\): "
    r"periods covered for at least half their length",
    "{a}-{b} saati P{p}-P{q} ders saatlerine ({c}-{d}) yuvarlandı: en az yarısı dolu ders saatleri",
)
_r(
    r"time (?P<a>\d\d:\d\d)-(?P<b>\d\d:\d\d) snapped to P(?P<p>\d+)-P(?P<q>\d+) \((?P<c>\d\d:\d\d)-(?P<d>\d\d:\d\d)\): "
    r"no period is covered for half its length; the one it covers most",
    "{a}-{b} saati P{p}-P{q} ders saatlerine ({c}-{d}) yuvarlandı: hiçbir ders saati yarısına kadar dolmuyor; en çok "
    "dolan alındı",
)
_r(
    r"time (?P<a>\d\d:\d\d)-(?P<b>\d\d:\d\d) is outside the period grid",
    "{a}-{b} saati ders saati çizelgesinin dışında",
)
_r(r"time range outside grid", "saat aralığı ders saati çizelgesinin dışında")
_r(r"end time (?P<t>\d\d:\d\d) is before the first period", "bitiş saati {t} ilk ders saatinden önce")
_r(
    r"end time (?P<t>\d\d:\d\d) snapped to P(?P<p>\d+) \((?P<e>\d\d:\d\d)\)",
    "bitiş saati {t}, P{p} ders saatine ({e}) yuvarlandı",
)
_r(
    r"start time (?P<t>\d\d:\d\d) is before the grid; snapped to P1",
    "başlangıç saati {t} çizelgeden önce; P1'e yuvarlandı",
)
_r(
    r"start time (?P<t>\d\d:\d\d) not on the grid; snapped to P(?P<p>\d+) \((?P<s>\d\d:\d\d)\)",
    "başlangıç saati {t} çizelgede yok; P{p} ders saatine ({s}) yuvarlandı",
)
_r(
    r"start time (?P<t>\d\d:\d\d) falls in a break; snapped to P(?P<p>\d+)",
    "başlangıç saati {t} teneffüse denk geliyor; P{p} ders saatine yuvarlandı",
)
# --- run labels the intake and the board importer write (the stored label stays English: it is a key) -------
_r(r"Grid import: (?P<f>.+)", "Tablo aktarımı: {f}")
_r(r"Baseline: imported schedule", "Temel: içe aktarılan program")
# --- review titles -----------------------------------------------------------------------------------------
_r(
    r"(?P<f>.+?): (?P<p>\d+) of (?P<t>\d+) rows read by the AI model wait for a person "
    r"\(accept, edit or reject each row\)",
    "{f}: yapay zekânın okuduğu {t} satırdan {p} tanesi bir kişinin kararını bekliyor (her satırı onaylayın, "
    "düzeltin ya da reddedin)",
)
_r(r"Same (?P<k>\w+)\? '(?P<a>.*)' and '(?P<b>.*)'", lambda m: f"Aynı {_ent(m['k'])} mı? '{m['a']}' ve '{m['b']}'")
_r(r"Same (?P<k>\w+)\?", lambda m: f"Aynı {_ent(m['k'])} mı?")
_r(
    r"(?P<f>.+?): (?P<n>\d+) rule-like text\(s\) need the AI model to become constraints",
    "{f}: {n} kural benzeri metin, kurala dönüşmek için yapay zekâ modeli bekliyor",
)
_r(
    r"Term (?P<code>\S+) \((?P<k>[\w ]+), (?P<w>\d+) weeks?\) from (?P<f>.*)",
    lambda m: f"Dönem {m['code']} ({_TERM_KINDS.get(m['k'], m['k'])}, {m['w']} hafta): {m['f']}",
)
_r(r"Finding", "Bulgu")
_r(r"Rule proposal", "Kural önerisi")
_r(r"Rule-like texts", "Kural benzeri metinler")
_r(r"File", "Dosya")
_r(r"Holiday", "Tatil")
_r(r"holiday:\S+ this holiday cannot be added", "Bu tatil eklenemez.")
_r(r"holiday:\S+ choose one of the terms that have these days", "Bu tatilin ekleneceği dönemi seçin.")
_r(
    re.escape(NOTHING_IN_CALENDAR),
    "Bu dosyada kullanılabilir bir satır bulunamadı: bir takvim dosyasında her tatil için tam tarih (gün, ay, yıl) ve "
    "tatilin adı yazmalı, örneğin 29.10.2026 Cumhuriyet Bayramı.",
)
_r(re.escape(NOTHING_IN_FILE), "Bu dosyada kullanılabilir bir satır bulunamadı.")
_r(
    re.escape(NO_HOLIDAY),
    "Takvim okundu ama satırlarının hiçbiri tatil değil: metninde örneğin “tatil” ya da “bayram” geçen satır tatil "
    "sayılır.",
)
_r(r"(?P<f>.+?): (?P<msg_m>.+)", "{f}: {msg_m}")  # "<file>: <message>" (file items): only when the message is known


def _one(line: str, depth: int = 0) -> str | None:
    for rx, tr in _RULES:
        m = rx.fullmatch(line)
        if m is None:
            continue
        if callable(tr):
            return tr(m)
        groups: dict[str, Any] = {}
        known = True
        for k, v in m.groupdict().items():
            if k.endswith("_m") and v is not None:
                inner = _one(v, depth + 1) if depth < 3 else None
                if inner is None:
                    known = False
                    break
                groups[k] = inner
            else:
                groups[k] = v if v is not None else ""
        if not known:
            continue
        return tr.format(**groups)
    return None


def localize(text: str | None, lang: str | None) -> str | None:
    """``text`` (lines of council messages) for a reader of ``lang``: Turkish where the catalogue knows the line."""
    if not text or (lang or "").lower()[:2] != "tr":
        return text
    return "\n".join(_one(line) or line for line in text.split("\n"))


def localize_item(item: dict[str, Any], lang: str | None) -> dict[str, Any]:
    """A review item with its title (and an issue's severity) for ``lang``; the English stays in ``title_en``."""
    if (lang or "").lower()[:2] != "tr":
        return item
    own = ("person_merge", "class_match", "holiday", "classification", "mapping")
    title_tr = item.get("title_tr") if item.get("kind") in own else None  # their own Turkish
    out = {**item, "title_en": item.get("title"), "title": title_tr or localize(item.get("title"), lang)}
    if isinstance(item.get("severity"), str):
        out["severity_label"] = SEVERITY_TR.get(item["severity"], item["severity"])
    return out


__all__ = [
    "ENTITY_TR",
    "FIELD_NAMES",
    "SEVERITY_TR",
    "SHEET_KINDS",
    "SHEET_QUESTIONS",
    "column_titles",
    "field_name",
    "localize",
    "localize_item",
    "option_labels",
]
