"""#269 (round 10, ACA-005): "What's new" in Turkish and English, per audience, up to date, in the image."""

from __future__ import annotations

import pytest
from app.api.v1 import org

from tests.crbs_env import env  # noqa: F401

HEADINGS = {
    "Everyone": "Herkes",
    "Teachers": "Öğretim elemanları",
    "Planning office": "Planlama ofisi",
    "Administrators": "Yöneticiler",
}
#: words of the people who build it, not of those who use it
JARGON = ("API", "CSV", "LDAP", "CP-SAT", "CRBS", "webhook", "endpoint", "IPv6", "parity", "optimizer", "!", "oda")


def _file(lang: str) -> list[dict]:  # type: ignore[type-arg]
    return org.parse_changelog(org.CHANGELOG.with_name(f"{lang}.md").read_text(encoding="utf-8"))


def test_r10_both_languages_have_the_same_releases_in_plain_words() -> None:
    import app

    en, tr = _file("en"), _file("tr")
    assert org.CHANGELOG.is_relative_to(app.__path__[0]), "the image has only app/"
    assert [(e["version"], e["date"]) for e in en] == [(e["version"], e["date"]) for e in tr]
    assert str(en[0]["date"]) >= "2026-12-30"
    for a, b in zip(en, tr, strict=True):
        assert set(a["sections"]) <= set(HEADINGS)
        assert [HEADINGS[k] for k in a["sections"]] == list(b["sections"])
        assert [len(v) for v in a["sections"].values()] == [len(v) for v in b["sections"].values()]
        for line in [x for e in (a, b) for v in e["sections"].values() for x in v]:
            assert len(line) <= 170 and not [w for w in JARGON if w in line.split() or w == "!" and w in line], line


async def test_r10_whats_new_in_the_persons_language_without_lines_they_cannot_use(env) -> None:  # noqa: F811
    _uid, teacher = await env.user("ogretmen@uni.edu.tr")
    url = "/api/v1/org/changelog"
    tr = (await env.client.get(url, params={"language": "tr"}, headers=teacher)).json()
    assert tr["language"] == "tr" and tr["unread"] is True
    heads = {k for e in tr["entries"] for k in e["sections"]}
    assert heads == {"Herkes", "Öğretim elemanları"}
    admin = (await env.client.get(url, params={"language": "en"}, headers=env.admin)).json()
    assert {k for e in admin["entries"] for k in e["sections"]} == set(HEADINGS) and admin["language"] == "en"
    # an unknown language, or a path, is only a name that has no file
    odd = (await env.client.get(url, params={"language": "../../../x"}, headers=teacher)).json()
    assert odd["language"] == "en" and odd["entries"]
    # seen in one language is seen in the other
    assert (await env.client.post(f"{url}/seen", headers=teacher)).status_code == 200
    assert (await env.client.get(url, params={"language": "tr"}, headers=teacher)).json()["unread"] is False


def test_r10_the_english_page_knows_every_built_in_feature_name() -> None:
    """#273: ``product-names.ts`` holds the names of TAG_LABELS with the same English words as TAG_LABELS_EN."""
    from pathlib import Path

    from app.services.rooms_features import TAG_LABELS, TAG_LABELS_EN

    path = Path(__file__).resolve().parents[2] / "frontend/src/lib/i18n/product-names.ts"
    if not path.exists():
        pytest.skip("no frontend checkout next to the backend")
    source = path.read_text(encoding="utf-8")
    for tag, (name, _category) in TAG_LABELS.items():
        key = f'"{name}"' if " " in name else name
        assert f'{key}: "{TAG_LABELS_EN[tag]}"' in source, name
