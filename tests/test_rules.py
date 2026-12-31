"""The promises the site makes: who is ranked, how form counts, and what a result may say."""
import json
from pathlib import Path

import pytest

from cricelo import audit, config, export, parse, records, results, sample
from cricelo.ratings import Ratings

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def raw(tmp_path_factory):
    d = tmp_path_factory.mktemp("raw")
    sample.write(d)
    return d


@pytest.fixture(scope="module")
def world(raw):
    return parse.load(raw)


def test_overseas_players_are_left_out_but_still_named_on_the_card(world, tmp_path):
    matches, names = world
    guest = matches[-1].balls[0].batter
    export.build({f: Ratings(matches, f) for f in config.FORMATS}, names, {}, {}, False, tmp_path, {guest: {"overseas": True}})
    assert guest not in {p["id"] for p in json.loads((tmp_path / "players.json").read_text())}
    site = json.loads((tmp_path / "site.json").read_text())
    assert guest not in {m["id"] for m in site["movers"]}
    assert any(m["n"].get(guest) == names[guest] for m in json.loads((tmp_path / "matches.json").read_text()))


def test_old_form_fades_but_the_career_still_counts(world):
    r = Ratings(world[0], "t20")
    # Same career, good years first or good years last.
    good, bad = [12.0] * 25, [0.0] * 25
    def run(vals):
        num = den = tot = 0.0
        for v in vals:
            num, den, tot = num * .97 * .93 + v, den * .97 * .93 + 1, tot + v      # a month apart
        return r._form("bat", num, den, tot, len(vals))
    assert run(bad + good) > 1.5 * run(good + bad) > 0
    # A year away changes little.
    assert abs(r._form("bat", 100, 15, 300, 40) - r._form("bat", 50, 7.5, 300, 40)) < .15 * r._form("bat", 100, 15, 300, 40)


def test_win_chance_starts_level_and_ends_settled(world):
    c = Ratings(world[0], "t20").ctx
    m = next(m for m in c.matches if m.id in c.impact and "wicket" in m.result)
    moved = {i: sum(c.impact[m.id][k] for k, b in enumerate(m.balls) if b.inn == i) / c.swing for i in (0, 1)}
    assert abs(moved[1] - (.5 + moved[0])) < .12       # what the first side gained, the chasers had to win back


def test_every_figure_matches_a_separate_count(raw, world, tmp_path):
    matches, names = world
    export.build({f: Ratings(matches, f) for f in config.FORMATS}, names, {}, {}, False, tmp_path)
    report, off, notes = audit.run(raw, tmp_path)
    assert not off and not notes.get("result does not match the scorecard"), report


def test_results_file_is_true_to_itself():
    data = json.loads((ROOT / "results.json").read_text())
    clubs = {t for m in data for t in m["t"]}
    assert len(results.load(ROOT / "results.json", clubs)) == len(data)
    won = next(m for m in data if m.get("by", [""])[0] == "innings")
    assert results.problems({**won, "by": ["innings", won["by"][1] + 1]}, clubs)
    assert results.problems({**won, "t": ["Nobody CC", won["t"][1]]}, clubs)


def test_a_result_makes_way_for_the_full_match(world):
    m = world[0][-1]
    entry = dict(d=m.date, to=m.date, f=m.fmt, t=list(reversed(m.teams)), i=[])
    assert results.waiting([entry], world[0]) == []
    assert results.waiting([{**entry, "d": "2027-02-01", "to": "2027-02-01"}], world[0])


def test_records_count_innings_like_a_scorecard(tmp_path):
    ball = lambda a="A", n="B", r=0, **k: dict(batter=a, bowler="Z", non_striker=n, runs=dict(batter=r, extras=0, total=r), **k)
    people = {n: n * 8 for n in "ABCZ"}
    raw = dict(info=dict(dates=["2026-01-01"], gender="male", match_type="T20", team_type="international", teams=["Sri Lanka", "X"], outcome={},
                         players={"Sri Lanka": ["A", "B", "C"], "X": ["Z"]}, registry=dict(people=people)),
               innings=[dict(team="Sri Lanka", overs=[dict(over=0, deliveries=[ball(r=6), ball(wickets=[dict(kind="bowled", player_out="A")]), ball("C", r=4)])])])
    (tmp_path / "_intl").mkdir()
    (tmp_path / "_intl" / "1.json").write_text(json.dumps(raw))
    got = records.tally(records.internationals(tmp_path, set(people.values())), set(people.values()))
    assert got["A" * 8]["t20i"][:2] == [1, [1, 0, 6, "6", 2, 0, 0, 0, 1]]
    assert got["B" * 8]["t20i"][1][:4] == [1, 1, 0, "0*"]          # never faced, still an innings and a not out
    assert "Z" * 8 not in got                                       # opponents get no record here
