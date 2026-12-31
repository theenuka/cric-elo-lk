"""Read Cricsheet JSON into flat balls."""
import json
from dataclasses import dataclass, field
from pathlib import Path

from .config import BOWLER_WICKETS, NOT_OUT_KINDS, TOURNAMENTS


@dataclass
class Ball:
    inn: int
    over: int
    batter: str
    bowler: str
    runs: int        # off the bat
    charged: int     # against the bowler: bat + wides + no balls
    total: int       # everything, for the team score
    faced: bool
    legal: bool
    out: str | None      # id of the player dismissed
    bowler_wkt: bool
    wkts: int        # wickets down before this ball
    kind: str = ""
    hands: tuple = ()    # fielders in the dismissal


@dataclass
class Match:
    id: str
    date: str
    event: str
    fmt: str
    venue: str
    season: str
    teams: list
    winner: str | None
    result: str
    squads: dict
    rain: bool = False      # decided by the rain rule, so the target moved
    order: dict = field(default_factory=dict)   # (inn, player) -> batting position
    bat_team: dict = field(default_factory=dict)
    balls: list = field(default_factory=list)
    scores: list = field(default_factory=list)
    card: list | None = None      # set when only the scorecard is known


def result_line(o):
    if o.get("eliminator") or o.get("bowl_out"):
        return f"Match tied ({o.get('eliminator') or o.get('bowl_out')} won the super over)"
    if not o.get("winner"):
        return {"draw": "Match drawn", "tie": "Match tied", "no result": "No result"}.get(o.get("result"), "No result")
    by = o.get("by", {})
    s = lambda n, w: f"{n} {w}{'' if n == 1 else 's'}"
    if "innings" in by:
        how = f"an innings and {s(by.get('runs', 0), 'run')}"
    else:
        how = s(by["runs"], "run") if "runs" in by else s(by["wickets"], "wicket") if "wickets" in by else None
    return f"{o['winner']} won" + (f" by {how}" if how else "") + (f" ({o['method']})" if o.get("method") else "")


def read_match(path, names, event=None, fmt=None, want=None):
    raw = json.loads(Path(path).read_text())
    info = raw["info"]
    event, fmt = (event, fmt(info)) if event else TOURNAMENTS.get(Path(path).parent.name, (None, None))
    if fmt is None or info.get("gender") == "female" or (want and not want(info)):
        return None
    reg = info["registry"]["people"]
    pid = lambda n: reg.get(n, "name:" + n)
    for team in info["players"].values():
        for n in team:
            names[pid(n)] = n
    m = Match(id=Path(path).stem, date=info["dates"][0], event=event, fmt=fmt,
              venue=info.get("venue", "Unknown"), season=str(info.get("season", "")),
              teams=info["teams"], winner=info.get("outcome", {}).get("winner") or info.get("outcome", {}).get("eliminator"),
              result=result_line(info.get("outcome", {})),
              rain=bool(info.get("outcome", {}).get("method")),
              squads={t: [pid(n) for n in ps] for t, ps in info["players"].items()})
    for i, inn in enumerate(raw.get("innings", [])):
        if inn.get("super_over"):
            continue
        m.bat_team[i] = inn["team"]
        wkts = runs = legal_balls = 0
        for ov in inn.get("overs", []):
            for d in ov["deliveries"]:
                ex = d.get("extras", {})
                wide, nb = ex.get("wides", 0), ex.get("noballs", 0)
                out, by_bowler, how, hands = None, False, "", ()
                for w in d.get("wickets", []):
                    if w["kind"] in NOT_OUT_KINDS:
                        continue
                    out, by_bowler, how = pid(w["player_out"]), w["kind"] in BOWLER_WICKETS, w["kind"]
                    hands = tuple(pid(f["name"]) for f in w.get("fielders", []) if f.get("name") and not f.get("substitute"))
                    if how == "caught and bowled" and not hands:
                        hands = (pid(d["bowler"]),)
                for n in (d["batter"], d["non_striker"]):
                    m.order.setdefault((i, pid(n)), sum(k[0] == i for k in m.order) + 1)
                r = d["runs"]
                m.balls.append(Ball(i, ov["over"], pid(d["batter"]), pid(d["bowler"]),
                                    r["batter"], r["batter"] + wide + nb, r["total"],
                                    not wide, not (wide or nb), out, by_bowler, min(wkts, 9), how, hands))
                runs += r["total"]
                legal_balls += not (wide or nb)
                wkts += out is not None
        pen = inn.get("penalty_runs", {})        # given to the side, not to any ball
        runs += pen.get("pre", 0) + pen.get("post", 0)
        m.scores.append((inn["team"], runs, wkts, legal_balls, i, bool(inn.get("declared"))))
    return m


def load(folder):
    names, seen, matches = {}, set(), []
    for p in sorted(q for k in TOURNAMENTS for q in (Path(folder) / k).glob("*.json")):
        if p.stem in seen:
            continue
        seen.add(p.stem)
        m = read_match(p, names)
        if m and m.balls:
            matches.append(m)
    matches.sort(key=lambda m: (m.date, m.id))
    return matches, names
