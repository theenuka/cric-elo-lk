import json

import pytest
from scipy.stats import spearmanr

from cricelo import checks, config, export, parse, sample
from cricelo.ratings import Ratings


@pytest.fixture(scope="module")
def world(tmp_path_factory):
    d = tmp_path_factory.mktemp("raw")
    truth, _ = sample.write(d, seed=5)
    matches, names = parse.load(d)
    return truth, matches, names


def test_finds_the_good_players(world):
    truth, matches, _ = world
    for fmt, kind, floor in (("t20", "bat", .7), ("t20", "bowl", .5), ("fc", "bat", .75), ("fc", "bowl", .6)):
        r = Ratings(matches, fmt)
        ids = [p for p, ln in r.lines[kind].items() if ln.inns >= 8]
        assert spearmanr([r.now(kind, p) for p in ids], [truth[p][kind] for p in ids])[0] > floor, (fmt, kind)


def test_fielding_finds_safe_hands_and_treats_keepers_fairly(world):
    truth, matches, _ = world
    r = Ratings(matches, "fc")
    ids = [p for p, ln in r.lines["field"].items() if ln.inns >= 15]
    out = [p for p in ids if p not in r.keepers]
    assert spearmanr([r.now("field", p) for p in out], [truth[p]["hands"] for p in out])[0] > .45
    mid = lambda ps: sorted(r.now("field", p) for p in ps)[len(ps) // 2]
    assert abs(mid(out) - mid([p for p in ids if p in r.keepers])) < 150


def test_scale_and_history(world):
    _, matches, _ = world
    r = Ratings(matches, "t20")
    for kind in ("bat", "bowl"):
        for p, ln in r.lines[kind].items():
            assert 0 <= r.now(kind, p) < 1000
            assert [h[0] for h in ln.hist] == sorted(h[0] for h in ln.hist)


def test_early_wicket_costs_more_than_a_late_one(world):
    _, matches, _ = world
    c = Ratings(matches, "t20").ctx
    first = parse.Ball(0, 1, "a", "b", 0, 0, 0, True, True, "a", True, 0)
    last = parse.Ball(0, 19, "a", "b", 0, 0, 0, True, True, "a", True, 0)
    assert c.cost(first) > 3 * c.cost(last) > 0


def test_run_out_is_not_the_bowlers_wicket(tmp_path):
    ball = lambda **k: dict(batter="A", bowler="Z", non_striker="B", runs=dict(batter=0, extras=0, total=0), **k)
    names = ["A", "B", "C"]
    raw = dict(info=dict(dates=["2026-01-01"], gender="male", teams=["X", "Y"], outcome={}, players=dict(X=names, Y=["Z"]),
                         registry=dict(people={n: n.lower() for n in names + ["Z"]})),
               innings=[dict(team="X", overs=[dict(over=0, deliveries=[
                   ball(wickets=[dict(kind="run out", player_out="B")]), ball(wickets=[dict(kind="retired hurt", player_out="A")]),
                   ball(extras=dict(wides=1)), ball(wickets=[dict(kind="bowled", player_out="A")])])])])
    (tmp_path / "mct").mkdir()
    (tmp_path / "mct" / "1.json").write_text(json.dumps(raw))
    m = parse.load(tmp_path)[0][0]
    assert [b.bowler_wkt for b in m.balls] == [False, False, False, True]
    assert [b.out for b in m.balls] == ["b", None, None, "a"]
    assert [b.faced for b in m.balls] == [True, True, False, True]


def test_lpl_and_club_cricket_mix(world):
    _, matches, _ = world
    t20 = [m for m in matches if m.fmt == "t20"]
    kept = [m.event for m in t20]
    try:
        for m in t20[::3]:
            m.event = config.LPL
        r = Ratings(matches, "t20")
        assert r.ctx.level[config.LPL] == 0 and abs(r.ctx.level["Major Clubs T20"]) < 0.3
    finally:
        for m, e in zip(t20, kept):
            m.event = e


def test_bad_update_is_held(world, tmp_path):
    _, matches, names = world
    r = {"t20": Ratings(matches, "t20")}
    for d in ("old", "new"):
        export.build(r, names, {}, {}, True, tmp_path / d)
    assert checks.compare(tmp_path / "old", tmp_path / "new") == []
    f = tmp_path / "new/players.json"
    ps = json.loads(f.read_text())
    x = next(p["f"]["t20"]["bat"] for p in ps if p["f"].get("t20", {}).get("bat", {}).get("rk") == 5)
    x["p"] -= config.MAX_JUMP + 1
    f.write_text(json.dumps(ps))
    assert len(checks.compare(tmp_path / "old", tmp_path / "new")) == 1
