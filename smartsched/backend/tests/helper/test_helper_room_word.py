"""The helper calls a room "derslik", as every page does; "salon" stays only as a word people may type (synonyms) and in
"sınav salonu"."""

from __future__ import annotations

import ast
import re
from pathlib import Path

import app.ai.helper as helper
import yaml

ROOT = Path(helper.__file__).parent


def test_the_cards_of_the_helper_say_derslik() -> None:
    said = []
    for path in [*(ROOT / "actions").glob("*.py"), ROOT / "files.py"]:
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Constant) and isinstance(node.value, str):
                if re.search(r"\bsalon", node.value, re.I) and "sınav salon" not in node.value:
                    said.append(f"{path.name}:{node.lineno}: {node.value}")
    assert said == []


def test_the_features_the_helper_shows_say_derslik() -> None:
    entries = yaml.safe_load((ROOT / "features.yaml").read_text(encoding="utf-8"))
    entries = entries if isinstance(entries, list) else entries["features"]
    for e in entries:
        shown = [e["title"]["tr"], *e["path"]["tr"], *(e.get("steps") or {}).get("tr", [])]
        assert not [t for t in shown if re.search(r"\bsalon", t, re.I)], e["id"]
