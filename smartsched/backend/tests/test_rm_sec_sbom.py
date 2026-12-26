"""``scripts/security/sbom.py``: the CycloneDX lists of the two lock files, on the locks the images install from."""

from __future__ import annotations

import importlib.util
import json
import re
import tomllib
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[3]
SCRIPT = REPO / "scripts" / "security" / "sbom.py"


@pytest.fixture(scope="module")
def sbom():  # type: ignore[no-untyped-def]
    spec = importlib.util.spec_from_file_location("sbom", SCRIPT)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_every_locked_package_is_listed_with_its_hashes(sbom, tmp_path, capsys):  # type: ignore[no-untyped-def]
    assert sbom.main(["--out", str(tmp_path)]) == 0
    backend, frontend = (json.loads((tmp_path / f"{n}.cdx.json").read_text("utf-8")) for n in ("backend", "frontend"))
    lock = (REPO / "smartsched/backend/requirements.lock").read_text("utf-8")
    pins = dict(re.findall(r"^([A-Za-z0-9._-]+)==([^\s;]+)", lock, re.M))
    assert {c["name"]: c["version"] for c in backend["components"]} == {k.lower(): v for k, v in pins.items()}
    refs = [c["externalReferences"][0] for c in backend["components"]]
    assert sum(len(r["hashes"]) for r in refs) == lock.count("--hash=sha256:")

    # the packages package.json asks for at run time are all there; the build and test tools are not
    package = json.loads((REPO / "smartsched/frontend/package.json").read_text("utf-8"))
    names = {"/".join(x for x in (c.get("group"), c["name"]) if x) for c in frontend["components"]}
    assert set(package["dependencies"]) <= names and "vitest" not in names
    for c in frontend["components"]:
        assert re.fullmatch(r"[0-9a-f]{128}", c["externalReferences"][0]["hashes"][0]["content"]), c["purl"]
    for data in (backend, frontend):
        assert (data["bomFormat"], data["specVersion"]) == ("CycloneDX", "1.5")
        bom_refs = [c["bom-ref"] for c in data["components"]]
        assert len(set(bom_refs)) == len(bom_refs) and bom_refs == sorted(bom_refs)
    assert "packages" in capsys.readouterr().out

    first = (tmp_path / "backend.cdx.json").read_bytes()
    assert sbom.main(["--out", str(tmp_path)]) == 0
    assert (tmp_path / "backend.cdx.json").read_bytes() == first  # comparable between releases


def test_dev_tools_are_marked_as_excluded(sbom):  # type: ignore[no-untyped-def]
    boms = sbom.build(dev=True)
    scope = {c["name"]: c["scope"] for c in boms["backend"]["components"]}
    assert (scope["pytest"], scope["setuptools"], scope["fastapi"]) == ("excluded", "excluded", "required")
    project = tomllib.loads((REPO / "smartsched/backend/pyproject.toml").read_text("utf-8"))["project"]
    wanted = {re.split(r"[\[<>=~! ;]", d, maxsplit=1)[0].lower().replace("_", "-") for d in project["dependencies"]}
    assert wanted <= set(scope)
    assert {c["name"]: c["scope"] for c in boms["frontend"]["components"]}["vitest"] == "excluded"


def test_an_unreadable_or_unhashed_line_is_an_error(sbom):  # type: ignore[no-untyped-def]
    with pytest.raises(ValueError, match="not a pinned requirement"):
        sbom.python_components("fastapi>=0.1\n")
    with pytest.raises(ValueError, match="no hash for fastapi"):
        sbom.python_components("fastapi==0.1\n")
