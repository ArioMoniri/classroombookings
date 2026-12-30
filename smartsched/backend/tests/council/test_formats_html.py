"""Web pages as intake files: ``.html`` / ``.htm`` and the ``.xls`` a student information system exports as HTML."""

from __future__ import annotations

import time

import pytest
from app.core.safe_files import UnsafeFileError
from app.council import fastpath, formats, i18n
from app.council.render import RenderError, render_file
from app.importers.planning_list import parse_planning_list

from tests.api_fixtures import login
from tests.council import exports
from tests.council.conftest import BAHAR_LIST
from tests.council.test_formats import _fast, _strip
from tests.council.test_formats_api import upload

HEAD = "<tr><th>Ders Kodu</th><th>Gün</th><th>Başlangıç</th></tr>"
ROW = "<tr><td>İŞL 101</td><td>Çarşamba</td><td>13.30</td></tr>"


def cells(page: str | bytes, name: str = "liste.html") -> list[list[str]]:
    data = page.encode() if isinstance(page, str) else page
    r = render_file(data, name)
    assert r.format == "html" and len(r.grids) == 1, r.summary()
    return r.grids[0].cells


@pytest.mark.parametrize("name", ["liste.html", "liste.htm", "liste.xls", "liste"])
def test_a_page_is_known_by_its_content_whatever_its_name(name):
    page = f"<!DOCTYPE html>\n<html><body><table>{HEAD}{ROW}</table></body></html>".encode()
    assert formats.precheck(name, page) == "html"
    r = render_file(page, name)
    assert r.grids[0].cells[1] == ["İŞL 101", "Çarşamba", "13.30"]
    assert bool(r.warnings) is name.endswith(".xls")
    for w in r.warnings:
        assert "web sayfası" in str(i18n.localize(w, "tr"))


def test_a_bare_table_and_a_page_with_a_comment_before_it_are_pages_and_data_stays_xml():
    assert formats.detect_format("a.xls", f"<table>{HEAD}{ROW}</table>".encode()) == "html"
    assert formats.detect_format("a.xls", f"<!-- rapor -->\n<table>{HEAD}{ROW}</table>".encode()) == "html"
    assert formats.detect_format("a.xml", b"<table><tr><td>1</td></tr><tr><td>2</td></tr></table>") == "xml"
    assert formats.detect_format("a.xml", b"<?xml version='1.0'?><dersler><d/><d/></dersler>") == "xml"


@pytest.mark.parametrize(
    ("encoding", "charset"),
    [("cp1254", "windows-1254"), ("cp1254", "iso-8859-9"), ("cp1254", "iso-8859-1"), ("cp1254", "none-such")]
    + [("utf-8", "utf-8"), ("utf-8", "windows-1254"), ("utf-8-sig", "windows-1254"), ("utf-16", "utf-16")],
)
def test_turkish_letters_whatever_the_page_says(encoding, charset):
    page = f"<html><head><meta charset='{charset}'></head><body><table>{HEAD}{ROW}</table></body></html>"
    assert cells(page.encode(encoding))[1] == ["İŞL 101", "Çarşamba", "13.30"]


def test_another_named_code_page_is_read_as_named():
    page = f"<html><meta charset=windows-1250><table>{HEAD}<tr><td>Łódź<td>x<td>y</table></html>"
    assert cells(page.encode("cp1250", "replace"))[1][0] == "Łódź"


def test_spans_entities_line_breaks_and_missing_end_tags():
    page = """<table>
      <tr><th rowspan=2>Bina<th colspan="2">Kapasite
      <tr><th>Ders<th>Sınav
      <tr><td rowspan="3">A&nbsp;Blok</td><td>40</td><td>20<br>(yedek   5)
      <tr><td colspan=2>k&#305;s &amp; yaz &lt;b&gt;</td></tr>
      <tr><td>1<td>2
    </table>"""
    assert cells(page) == [
        ["Bina", "Kapasite", "Kapasite"],
        ["Bina", "Ders", "Sınav"],
        ["A Blok", "40", "20\n(yedek 5)"],
        ["A Blok", "kıs & yaz <b>", "kıs & yaz <b>"],
        ["A Blok", "1", "2"],
    ]


def test_scripts_styles_lists_and_hidden_text_are_not_read_and_nothing_is_loaded(monkeypatch):
    import socket

    def no_network(*_a, **_k):
        raise AssertionError("a page loaded something")

    monkeypatch.setattr(socket.socket, "connect", no_network)
    page = """<html><head><link rel=stylesheet href="http://x.invalid/a.css"><script>document.write("<table><tr><td>a")
      </script></head><body><img src="http://x.invalid/p.png"><table><tr><td>Tarih<td>Etkinlik
      <tr><td><span style="display: none">20261029</span>29.10.2026<td><script>var a = "<td>zararlı</td>";</script>
      Bayram<select><option>Bir<option>İki</select></table></body></html>"""
    assert cells(page) == [["Tarih", "Etkinlik"], ["29.10.2026", "Bayram"]]


def test_an_entity_bomb_stays_text():
    bomb = '<!DOCTYPE html [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]>'
    page = f"{bomb}<html><body><table>{HEAD}<tr><td>&b;<td>x<td>y</table></body></html>"
    assert cells(page)[1][0] == "&b;"


def test_layout_tables_are_dropped_and_a_table_inside_a_cell_is_its_text():
    page = f"""<table><tr><td>Menü<td><h2>2026 Bahar</h2>
        <table><caption>Ders listesi</caption>{HEAD}
          <tr><td><table><tr><td>MAT<td>112</table><td>Salı<td>08:30</table>
        <table>{HEAD}{ROW}</table></table>"""
    r = render_file(page.encode(), "sayfa.html")
    assert [g.name for g in r.grids] == ["Ders listesi", "Table 2"]
    assert r.grids[0].cells[1] == ["MAT 112", "Salı", "08:30"]
    assert r.grids[1].ref(1) == {"table": 2, "row": 2}


def test_the_sheet_names_excel_writes_and_a_heading_name_the_tables():
    names = "<!--[if gte mso 9]><xml><x:Name>1. Hafta</x:Name><x:Name>Vize &amp; ara</x:Name></xml><![endif]-->"
    two = f"<html><head>{names}</head><body><table>{HEAD}{ROW}</table><table>{HEAD}{ROW}</table></body></html>"
    assert [g.name for g in render_file(two.encode(), "p.xls").grids] == ["1. Hafta", "Vize & ara"]
    one = f"<h1>Güz <i>2026</i></h1><p>metin</p><table>{HEAD}{ROW}</table>"
    assert render_file(f"<body>{one}</body>".encode(), "p.html").grids[0].name == "Güz 2026"


def test_a_page_without_a_table_is_refused_in_both_languages():
    with pytest.raises(RenderError, match="no table") as exc:
        formats.precheck("not.html", "<html><body><p>Yalnız metin</p></body></html>".encode())
    assert "tablo yok" in str(i18n.localize(str(exc.value), "tr"))


@pytest.mark.parametrize(
    "page",
    [
        f"<table><tr><td colspan=100000>{'x' * 5}<td>y<tr><td>1<td>2</table>",
        "<table>" + "<tr><td>a<td>b" * 20_001 + "</table>",
        "<table><tr>" + "<td>a" * 401 + "</table>",
        "<table><tr><td>a<td>" * 40,
        ("<table>" + "<tr><td colspan=399><td>x" * 6_000 + "</table>") * 2,
        "<table><tr><td>a" + "<b>" * 1_000_001,
    ],
    ids=["colspan", "rows", "columns", "nesting", "cells", "elements"],
)
def test_oversized_pages_are_413(page):
    start = time.monotonic()
    with pytest.raises(UnsafeFileError) as exc:
        formats.precheck("bomb.html", page.encode())
    assert exc.value.status == 413 and time.monotonic() - start < 20
    assert i18n.localize(exc.value.message, "tr") != exc.value.message


def test_a_long_rowspan_ends_with_its_table_and_empty_fillers_add_no_columns():
    page = "<table><tr><td rowspan=65534>A<td>1<tr><td>2<td colspan=16384 style='mso-ignore:colspan'></td></table>"
    assert cells(page) == [["A", "1"], ["A", "2"]]


@pytest.mark.parametrize(("colour", "lost"), [("", set()), (" bgcolor=#ffffff", set()), (" bgcolor=yellow", {"fills"})])
def test_a_coloured_cell_is_known_as_a_lost_mark(colour, lost):
    page = f"<table><tr><td>a<td>b<tr><td>c<td>d<tr><td>08:30<td{colour}>MAT 112</table>"
    assert render_file(page.encode(), "p.html").lost == lost


def test_the_bahar_list_saved_as_a_page_gives_the_workbooks_records(tmp_path):
    shape, recs, rendered = _fast(tmp_path, "Bahar.xls", exports.html_page(BAHAR_LIST))
    assert shape == "planning-list" and [g.name for g in rendered.grids] == ["Sayfa1"]
    base, _ = fastpath.planning_records(BAHAR_LIST, BAHAR_LIST.name)
    a, b = ([_strip(r) for r in x if r["type"] == "meeting"] for x in (base, recs))
    assert len(b) == len(a) == 1525
    differ = [(x, y) for x, y in zip(a, b, strict=True) if x != y]
    assert len(differ) <= 5, differ[:2]


def test_the_importer_reads_the_page_like_the_workbook(tmp_path):
    path = tmp_path / "Bahar.xls"
    path.write_bytes(exports.html_page(BAHAR_LIST))
    a = {r.row: r for r in parse_planning_list(BAHAR_LIST, max_week=14).rows}
    b = {r.row: r for r in parse_planning_list(formats.workbook_for(path, path.name), max_week=14).rows}
    assert a.keys() == b.keys()
    fields = ("start_time", "end_time", "weeks", "label", "enrolment", "class_years")
    differ = [(row, f) for row in a for f in fields if getattr(a[row], f) != getattr(b[row], f)]
    assert differ == [], differ[:10]


async def test_an_export_named_xls_goes_through_the_importer(client):
    h = await login(client)
    job = await upload(client, h, ("Bahar Derslik Planlama Listesi v5.xls", exports.html_page(BAHAR_LIST)), ai="false")
    f = job["files"][0]
    assert f["status"] == "DONE" and f["format"] == "html" and f["route"] == "fast:planning-list", f
    assert f["route_kind"] == "structured"
