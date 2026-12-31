"""The find-room headline: "1 free rooms · 1/1 dates open" said a wrong plural and a date count nobody asked for."""

from __future__ import annotations

import inspect

import pytest
from app.services import find_room


@pytest.mark.parametrize(
    ("free", "open_dates", "dates", "en", "tr"),
    [
        (1, 1, 1, "1 free room", "1 boş derslik"),
        (3, 1, 1, "3 free rooms", "3 boş derslik"),
        (0, 0, 1, "0 free rooms · 0/1 dates open", "0 boş derslik · 0/1 tarih açık"),
        (2, 4, 5, "2 free rooms · 4/5 dates open", "2 boş derslik · 4/5 tarih açık"),
    ],
)
def test_headline(free: int, open_dates: int, dates: int, en: str, tr: str) -> None:
    assert find_room.headline(free, open_dates, dates) == {"text_tr": tr, "text_en": en}
    assert "headline(" in inspect.getsource(find_room.find_rooms)
