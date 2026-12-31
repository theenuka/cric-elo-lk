"""Rating first-class matches from a scorecard, and reading cricketdata.org's."""
import json

import numpy as np
import pytest

from cricelo import cards, config, cricketdata, export, parse, records, sample
from cricelo.ratings import Ratings


@pytest.fixture(scope="module")
def world(tmp_path_factory):
    d = tmp_path_factory.mktemp("raw")
    sample.write(d)
    return parse.load(d)


def test_a_scorecard_gives_nearly_the_same_rating(world):
    matches, names = world
    fc = [m for m in matches if m.fmt == "fc"]
    cut = int(len(fc) * .6)
    full = Ratings(fc, "fc")
    mixed = Ratings(fc[:cut] + [cards.to_match(cards.from_balls(m, names), lambda n, t: n) for m in fc[cut:]], "fc", scale=full.scale)
    for kind in ("bat", "bowl", "field"):
        ids = [p for p in full.lines[kind] if full.ranked(kind, p, full.day)]
        a, b = [np.array([r.now(kind, p) for p in ids]) for r in (full, mixed)]
        assert np.corrcoef(a, b)[0, 1] > .97, kind
        assert np.median(abs(a - b)) < 25, kind


def test_cards_from_balls_add_up_and_count_the_same(world):
    matches, names = world
    fc = [m for m in matches if m.fmt == "fc"][:20]
    show = {p for m in fc for ps in m.squads.values() for p in ps}
    made = [cards.from_balls(m, names) for m in fc]
    assert not [p for c in made for p in cards.problems(c)]
    a, b = records.tally(fc, show), records.tally([cards.to_match(c, lambda n, t: n) for c in made], show)
    assert all(a[p]["fc"][1:] == b[p]["fc"][1:] for p in b)


def theirs(m, names, mid):
    """The same match the way cricketdata.org writes it."""
    c = cards.from_balls(m, names)
    short = lambda p: " ".join([names[p].split()[0], names[p].split()[-1]])
    return dict(id=mid, matchType="test", status=m.result, venue=m.venue, date=m.date, teams=m.teams, matchWinner=m.winner,
                score=[dict(r=i["r"], w=i["w"], o=0, inning=f"{m.teams[i['t']]} Inning 1") for i in c["i"]],
                scorecard=[dict(inning=f"{m.teams[i['t']]} Inning 1",
                                batting=[{"batsman": dict(id="x", name=short(p)), "dismissal-text": "c A b B" if out else "not out", "r": r, "b": b, "4s": f4, "6s": f6} for p, r, b, f4, f6, out in i["bat"]],
                                bowling=[dict(bowler=dict(id="x", name=short(p)), o=f"{b // 6}.{b % 6}", m=0, r=r, w=w) for p, b, r, w in i["bowl"]],
                                catching=[dict(catcher=dict(name=short(p)), catch=ct, stumped=st, runout=ro) for p, (ct, st, ro) in i["field"].items()]) for i in c["i"]])


def test_newer_matches_come_in_and_find_the_right_players(world, tmp_path):
    matches, names = world
    fc = [m for m in matches if m.fmt == "fc"]
    late, early = fc[-3:], [m for m in matches if m not in fc[-3:]]
    clubs = {t: {} for m in fc for t in m.teams}
    wire = {f"{k}{'0' * 9}": m for k, m in zip("abc", late)}
    asked = []

    def get(path, **q):
        asked.append(path)
        if path == "series":
            return [dict(id="s", name="Major League Tournament 2026-27", startDate="", endDate="", matches=3), dict(id="t", name="Something else")]
        if path == "series_info":
            return dict(matchList=[dict(id=i, date=m.date, teams=m.teams, matchEnded=True, matchType="test") for i, m in wire.items()] + [dict(id="z", date="2030-01-01", teams=["India", "Australia"], matchEnded=True)])
        return theirs(wire[q["id"]], names, q["id"])

    early = [m for m in early if m.fmt != "fc" or m.date < late[0].date]
    assert cricketdata.update(tmp_path, early, clubs, get) == 3
    assert cricketdata.update(tmp_path, early, clubs, get) == 0 and asked.count("match_scorecard") == 3       # nothing asked twice
    got = cards.load(tmp_path, early, dict(names), {})
    assert len(got) == 3
    for a, b in zip(sorted(got, key=lambda m: m.date), late):
        assert {p for ps in a.squads.values() for p in ps} <= {p for ps in b.squads.values() for p in ps}
    assert cards.load(tmp_path, matches, dict(names), {}) == []       # and they go once the real match is here


def test_a_card_that_does_not_add_up_is_refused(world):
    c = cards.from_balls([m for m in world[0] if m.fmt == "fc"][0], world[1])
    c["i"][0]["bat"][0][1] += 90
    assert cards.problems(c)
    assert cricketdata.card(dict(id="q", teams=["India", "Australia"], scorecard=[]), {"Colts Cricket Club": {}}, "2026-01-01") is None


@pytest.mark.parametrize("name, team, want", [
    ("Pavan Rathnayake", "Colombo Cricket Club", "a"), ("Pavan Rathnayaka", "Colombo Cricket Club", "a"), ("Milan Rathnayake", "Moors Sports Club", "b"),
    ("Avishka Fernando", "Sinhalese Sports Club", "c"), ("Nobody Here", "Moors Sports Club", "card:nobody-here"), ("Duvindu Tillakaratne", "Moors Sports Club", "d")])
def test_names(name, team, want):
    M = lambda **sq: parse.Match("1", "2026-01-01", "Major League", "fc", "", "", [], None, "", {k.replace("_", " "): v for k, v in sq.items()})
    ms = [M(Colombo_Cricket_Club=["a", "e"], Moors_Sports_Club=["b", "d"]), M(Sinhalese_Sports_Club=["c", "f"])]
    names = dict(a="P Rathnayake", b="RMMP Rathnayake", c="WIA Fernando", d="DS Tillakaratne", e="DS Thilakaratne", f="MNK Fernando")
    people = {"b": {"name": "Milan Rathnayake"}, "f": {"name": "Nuwanidu Fernando"}}
    assert cards.Names(ms, names, people).find(name, team) == want
