"""First-class matches known only from their scorecard.

A first-class ball is priced by the innings it was bowled in and nothing else, so runs, balls and
wickets from a scorecard give almost the same rating as the ball-by-ball file (`python -m cricelo
cardcheck` measures how close). The one thing lost is who bowled to whom, so each batter is
credited with facing the whole attack, and each bowler with bowling to the whole order.
Cards live in data/cards and give way to the Cricsheet match when it arrives.
"""
import json
import re
import unicodedata
from collections import defaultdict
from datetime import date
from difflib import SequenceMatcher
from pathlib import Path

from .config import LPL
from .parse import Match


def plain(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z ]+", "", re.sub(r"[-.]", " ", s.lower())).strip()


class Names:
    """Find the Cricsheet player behind a name on a scorecard."""

    def __init__(self, matches, names, people):
        self.club, self.names, self.known = {}, names, {}
        for m in matches:
            if m.event != LPL:
                for t, ps in m.squads.items():
                    for p in ps:
                        self.club[p] = t
        for p, x in people.items():
            if x.get("club") and p in names:
                self.club[p] = x["club"][0]
        self.full = defaultdict(list)
        for p in self.club:
            self.full[plain(people.get(p, {}).get("name", names[p]))].append(p)

    def score(self, words, pid):
        have = plain(self.names[pid]).split()
        if not have or not words:
            return 0
        same = SequenceMatcher(None, words[-1], have[-1]).ratio()
        if same < .86:
            return 0
        given, mine = words[:-1], have[:-1]
        if not given or not mine:
            return same * .8
        initials = "".join(mine) if all(len(w) <= 6 for w in mine) and self.names[pid].split()[0].isupper() else "".join(w[0] for w in mine)
        if "".join(given) == "".join(mine):
            return same + 1
        if len(given[0]) <= 2 or len(given) > 1:
            return same + .3 if "".join(w[0] for w in given)[0] in initials else 0
        return same + .3 if given[0][0] in initials else 0

    def find(self, name, team):
        n = plain(name)
        hit = self.full.get(n, [])
        if len(hit) == 1:
            return hit[0]
        words = n.split()
        for pool in ([p for p, t in self.club.items() if t == team], list(self.club)):
            ranked = sorted(((self.score(words, p), p) for p in pool), reverse=True)[:2]
            if ranked and ranked[0][0] >= 1.1 and (len(ranked) < 2 or ranked[0][0] - ranked[1][0] > .08):
                return ranked[0][1]
        return "card:" + re.sub(r" +", "-", n)


def to_match(c, who):
    """Our card format -> a Match with no balls. `who(name, team)` gives the player id."""
    m = Match(id=c["id"], date=c["d"], event=c["e"], fmt=c["f"], venue=c.get("v") or "Unknown", season="", teams=c["t"],
              winner=c.get("won"), result=c["res"], squads={t: [] for t in c["t"]})
    m.card = []
    def pid(n, t):
        p = who(n, t)
        if p not in m.squads[t]:
            m.squads[t].append(p)
        return p
    for i, inn in enumerate(c["i"]):
        bat, bowl = c["t"][inn["t"]], c["t"][1 - inn["t"]]
        m.bat_team[i] = bat
        rows = [(pid(n, bat), r, b, x4, x6, bool(out)) for n, r, b, x4, x6, out in inn["bat"]]
        m.order.update({(i, r[0]): k + 1 for k, r in enumerate(rows)})
        m.card.append(dict(bat=rows, bowl=[(pid(n, bowl), b, r, w) for n, b, r, w in inn["bowl"]],
                           field=[(pid(n, bowl), ct, st, ro) for n, (ct, st, ro) in inn.get("field", {}).items()]))
        m.scores.append((bat, inn["r"], inn["w"], sum(x[1] for x in m.card[-1]["bowl"]), i, bool(inn.get("dec"))))
    return m


def problems(c):
    """A card that does not add up is left out rather than guessed at."""
    bad = []
    for k, inn in enumerate(c["i"]):
        bat, bowl = inn["bat"], inn["bowl"]
        if len(bat) < 2 or len(bowl) < 2:
            bad.append(f"innings {k + 1} is incomplete")
            continue
        off = inn["r"] - sum(x[1] for x in bat)
        if not 0 <= off <= max(60, inn["r"] * .2):
            bad.append(f"innings {k + 1}: batters made {inn['r'] - off} of {inn['r']}")
        if sum(bool(x[5]) for x in bat) != inn["w"] or sum(x[3] for x in bowl) > inn["w"]:
            bad.append(f"innings {k + 1}: wickets do not add up")
        faced, sent = sum(x[2] for x in bat), sum(x[1] for x in bowl)
        if not sent or abs(faced - sent) > max(12, .06 * sent):
            bad.append(f"innings {k + 1}: {faced} balls faced, {sent} bowled")
    if not c["i"]:
        bad.append("no innings")
    return bad


def load(folder, matches, names, people):
    """Cards for matches that Cricsheet does not have yet. Adds any new players to `names`."""
    have, out = [(m.fmt, frozenset(m.teams), date.fromisoformat(m.date)) for m in matches], []
    look = Names(matches, names, people)
    for f in sorted(Path(folder).glob("*.json")):
        c = json.loads(f.read_text())
        day = date.fromisoformat(c["d"])
        if c["f"] != "fc" or problems(c) or any(t == frozenset(c["t"]) and x == c["f"] and abs((d - day).days) <= 3 for x, t, d in have):
            continue
        def who(n, t):
            p = look.find(n, t)
            names.setdefault(p, n)
            return p
        out.append(to_match(c, who))
    return out


def from_balls(m, names):
    """The scorecard of a ball-by-ball match, to test how much a card loses."""
    inns = []
    for team, runs, wkts, _, i, dec in m.scores:
        bat, bowl, field = {}, defaultdict(lambda: [0, 0, 0]), defaultdict(lambda: [0, 0, 0])
        for (k, p), pos in sorted(m.order.items(), key=lambda x: x[1]):
            if k == i:
                bat[p] = [0, 0, 0, 0, 0]
        for b in m.balls:
            if b.inn != i:
                continue
            x = bat[b.batter]
            x[0] += b.runs; x[1] += b.faced; x[2] += b.runs == 4; x[3] += b.runs == 6
            if b.out:
                bat[b.out][4] = 1
            y = bowl[b.bowler]
            y[0] += b.legal; y[1] += b.charged; y[2] += b.bowler_wkt
            for h in b.hands:
                field[h][{"stumped": 1, "run out": 2}.get(b.kind, 0)] += 1
        if bat:
            inns.append(dict(t=m.teams.index(team), r=runs, w=wkts, dec=dec, bat=[[p, *v] for p, v in bat.items()], bowl=[[p, *v] for p, v in bowl.items()], field=dict(field)))
    return dict(id=m.id, d=m.date, f=m.fmt, e=m.event, v=m.venue, t=m.teams, won=m.winner, res=m.result, i=inns)
