"""Whole-career totals: read correctly, and only for the right player."""
import json
from datetime import date

from cricelo import careers

BOX = """{{Use dmy dates}}
{{Infobox cricketer
| name = Someone
| column1 = [[Test cricket|Test]]
| matches1 = 77 | runs1 = 5,040 | bat avg1 = 37.05
| 100s/50s1 = 11/24 | top score1 = 245<ref name="a">x|y</ref>
| deliveries1 = 132 | wickets1 = 1 | bowl avg1 = 118.00 | fivefor1 = 0
| best bowling1 = 1/10 | catches/stumpings1 = 132/–
| column2 = FC
| matches2 = 115 | runs2 = 7,773 | bat_avg2 = 40.27 | 100s_50s2 = 20/33 | top_score2 = 245
| deliveries2 = – | wickets2 = – | bowl_avg2 = – | five_for2 = – | best_bowling2 = – | catches_stumpings2 = 176/14
| column3 = [[List A cricket|LA]]
| matches3 = unknown | runs3 = 10
| date = 20 November | year = 2026 | source = {{cite web|url=https://x|title=a=b}}
}}
Text with {{another|matches1=5}} box."""
REC = {"test": [76, [141, 6, 5030, "245", 8614, 11, 24, 604, 60], [9, 132, 118, 1, "1/10", 0], [131, 5, 3]]}


def test_reads_the_box():
    got = careers.read(BOX)
    assert got["test"] == [77, 5040, 37.05, 11, 24, "245", 132, 1, 118.0, 0, "1/10", 132, 0]
    assert got["fc"] == [115, 7773, 40.27, 20, 33, "245", None, None, None, None, None, 176, 14]
    assert "la" not in got and got["date"] == "20 November 2026"
    assert careers.read("no box here") == {}


def test_a_namesake_is_refused():
    got = careers.read(BOX)
    assert careers.same(REC, got)
    other = {"test": [76, [141, 6, 5030, "112", 8614, 11, 24, 604, 60], [9, 132, 118, 1, "2/30", 0], [131, 5, 3]]}
    assert not careers.same(other, got)
    assert not careers.same({"test": [3, *REC["test"][1:]]}, got)
    assert not careers.same({"odi": REC["test"]}, got)


def test_weekly_and_keeps_the_last_copy(tmp_path, monkeypatch):
    f, ps = tmp_path / "careers.json", [{"id": "a", "name": "Someone", "rec": REC}]
    monkeypatch.setattr(careers, "texts", lambda titles: {"Someone": ("Someone", BOX)})
    assert careers.update(f, ps, {}, date(2026, 12, 31))
    assert json.loads(f.read_text())["players"]["a"]["fc"][0] == 115
    monkeypatch.setattr(careers, "texts", lambda titles: 1 / 0)
    assert not careers.update(f, ps, {}, date(2027, 1, 2))      # too soon to ask

    def down(titles):
        raise OSError("down")
    monkeypatch.setattr(careers, "texts", down)
    before = f.read_text()
    assert not careers.update(f, ps, {}, date(2027, 1, 20)) and f.read_text() == before
    monkeypatch.setattr(careers, "texts", lambda titles: {})
    assert not careers.update(f, ps, {}, date(2027, 1, 20)) and f.read_text() == before
