#!/usr/bin/env python3
"""Software bill of materials of a SmartSched release (CycloneDX 1.5 JSON), read from the two lock files.

    python3 -I scripts/security/sbom.py --out sbom/           # sbom/backend.cdx.json, sbom/frontend.cdx.json
    python3 -I scripts/security/sbom.py --dev --out sbom/     # the build and test tools too (scope "excluded")

* backend: ``smartsched/backend/requirements.lock`` (``--dev``: ``requirements-dev.lock`` and ``-build.lock`` too);
* frontend: ``smartsched/frontend/package-lock.json``, without the packages npm marks as development only.

Standard library only, no network, nothing installed: it lists exactly what the hash-checked installs may use. The same
locks give the same bytes (no timestamp; the serial number comes from the content), so two releases can be compared with
``diff``. The locks hold no dependency graph for the backend, so none is written. Runtime images (PostgreSQL, nginx,
...) are pinned in ``smartsched/deploy/pins.py`` and are not part of these files.
"""

from __future__ import annotations

import argparse
import base64
import json
import re
import sys
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import quote

REPO = Path(__file__).resolve().parents[2]
BACKEND = Path("smartsched/backend")
FRONTEND = Path("smartsched/frontend/package-lock.json")
SCOPES = ("excluded", "optional", "required")  # weakest first: a package needed twice keeps the strongest

_PIN = re.compile(r"^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?==([^\s;\\]+)\s*(?:;\s*(.*?))?\s*\\?$")
_HASH = re.compile(r"--hash=sha256:([0-9a-f]{64})")
_SPDX = re.compile(r"^[A-Za-z0-9.+() -]+$")


def _component(kind: str, name: str, version: str, scope: str) -> dict[str, Any]:
    path = "/".join(quote(p, safe="") for p in name.split("/"))
    purl = f"pkg:{kind}/{path}@{quote(version, safe='')}"
    out: dict[str, Any] = {"type": "library", "bom-ref": purl, "name": name, "version": version}
    if kind == "npm" and name.startswith("@"):
        out["group"], out["name"] = name.split("/", 1)
    return out | {"scope": scope, "purl": purl}


def python_components(text: str, scope: str = "required") -> list[dict[str, Any]]:
    """The pins of a ``uv pip compile --generate-hashes`` lock; a line it cannot read is an error, never skipped."""
    out: list[dict[str, Any]] = []
    hashes: list[dict[str, str]] = []
    for number, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("--hash="):
            found = _HASH.match(line)
            if found is None or not out:
                raise ValueError(f"line {number}: unreadable hash")
            hashes.append({"alg": "SHA-256", "content": found[1]})
            continue
        pin = _PIN.match(line)
        if pin is None:
            raise ValueError(f"line {number}: not a pinned requirement: {line[:80]}")
        name = re.sub(r"[-_.]+", "-", pin[1]).lower()
        item = _component("pypi", name, pin[2], scope)
        # one hash per published file (wheels, sdist): they belong to the distribution, not to the package
        hashes = []
        url = f"https://pypi.org/project/{name}/{pin[2]}/"
        item["externalReferences"] = [{"type": "distribution", "url": url, "hashes": hashes}]
        if pin[3]:
            item["properties"] = [{"name": "python:environment-marker", "value": pin[3]}]
        out.append(item)
    unhashed = [c["name"] for c in out if not c["externalReferences"][0]["hashes"]]
    if unhashed:
        raise ValueError(f"no hash for {', '.join(unhashed)}")
    return out


def npm_components(lock: dict[str, Any], dev: bool = False) -> list[dict[str, Any]]:
    if lock.get("lockfileVersion") not in (2, 3):
        raise ValueError("package-lock.json: lockfileVersion 2 or 3 expected")
    out = []
    for path, pkg in lock["packages"].items():
        if not path or pkg.get("link") or (pkg.get("dev") and not dev):
            continue
        scope = (
            "excluded"
            if pkg.get("dev")
            else "optional"
            if pkg.get("optional") or pkg.get("devOptional")
            else "required"
        )
        item = _component("npm", pkg.get("name") or path.rpartition("node_modules/")[2], pkg["version"], scope)
        if licence := pkg.get("license"):
            text = str(licence)
            item["licenses"] = [{"expression": text} if _SPDX.match(text) else {"license": {"name": text}}]
        if pkg.get("resolved"):
            ref: dict[str, Any] = {"type": "distribution", "url": pkg["resolved"]}
            if pkg.get("integrity"):
                ref["hashes"] = [
                    {"alg": alg.upper().replace("SHA", "SHA-"), "content": base64.b64decode(value).hex()}
                    for alg, _, value in (part.partition("-") for part in pkg["integrity"].split())
                ]
            item["externalReferences"] = [ref]
        out.append(item)
    return out


def merge(components: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """One entry per package and version (npm nests copies, the locks overlap), sorted by purl."""
    seen: dict[str, dict[str, Any]] = {}
    for item in components:
        old = seen.setdefault(item["purl"], item)
        old["scope"] = max(old["scope"], item["scope"], key=SCOPES.index)
    return [seen[k] for k in sorted(seen)]


def bom(name: str, components: list[dict[str, Any]]) -> dict[str, Any]:
    items = merge(components)
    serial = uuid.uuid5(uuid.NAMESPACE_URL, json.dumps([name, items], sort_keys=True))
    return {
        "bomFormat": "CycloneDX",
        "specVersion": "1.5",
        "serialNumber": f"urn:uuid:{serial}",
        "version": 1,
        "metadata": {"component": {"type": "application", "bom-ref": name, "name": name}},
        "components": items,
    }


def build(repo: Path = REPO, dev: bool = False) -> dict[str, dict[str, Any]]:
    backend = python_components((repo / BACKEND / "requirements.lock").read_text(encoding="utf-8"))
    if dev:
        for lock in ("requirements-dev.lock", "requirements-build.lock"):
            backend += python_components((repo / BACKEND / lock).read_text(encoding="utf-8"), "excluded")
    frontend = npm_components(json.loads((repo / FRONTEND).read_text(encoding="utf-8")), dev)
    return {"backend": bom("smartsched-backend", backend), "frontend": bom("smartsched-frontend", frontend)}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Write the CycloneDX SBOM of the backend and the frontend lock files.")
    ap.add_argument("--out", type=Path, required=True, help="folder for backend.cdx.json and frontend.cdx.json")
    ap.add_argument("--dev", action="store_true", help="include the build and test tools")
    args = ap.parse_args(argv)
    try:
        boms = build(dev=args.dev)
    except (OSError, ValueError, KeyError) as exc:
        print(f"sbom: {exc}", file=sys.stderr)
        return 1
    args.out.mkdir(parents=True, exist_ok=True)
    for name, data in boms.items():
        path = args.out / f"{name}.cdx.json"
        path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"{path}: {len(data['components'])} packages")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
