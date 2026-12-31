"""Plain career records, the way a scorecard site lists them: domestic by competition, then
internationals. These are for the player page only and play no part in the rating."""
from collections import defaultdict
from pathlib import Path

from . import parse
from .config import LPL

INTL = "_intl"      # data/raw/_intl holds Sri Lanka's men's internationals
KIND = {"Test": "test", "ODI": "odi", "T20": "t20i"}      # "IT20" marks games without official T20I status


def internationals(folder, show):
    """Only the matches that somebody on the site played for Sri Lanka."""
    names, out = {}, []
    for p in sorted((Path(folder) / INTL).glob("*.json")):
        m = parse.read_match(p, names, "International", lambda info: KIND.get(info.get("match_type")) if info.get("team_type") == "international" else None,
                             lambda info: any(info["registry"]["people"].get(n) in show for n in info["players"].get("Sri Lanka", [])))
        if m:
            m.squads = {t: ps for t, ps in m.squads.items() if t == "Sri Lanka"}
            out.append(m)
    return out


def tally(matches, show):
    """pid -> competition -> [batting], [bowling], [fielding]."""
    T = defaultdict(lambda: defaultdict(lambda: dict(m=0, bat=dict(i=0, no=0, r=0, b=0, hs=(-1, 0), h=0, f=0, x4=0, x6=0),
                                                     bowl=dict(i=0, b=0, r=0, w=0, bb=(0, 0), five=0), field=dict(ct=0, st=0, ro=0))))
    for m in matches:
        key = ("lpl" if m.event == LPL else "club") if m.fmt == "t20" else m.fmt
        side = {p for ps in m.squads.values() for p in ps} & show
        if not side:
            continue
        for p in side:
            T[p][key]["m"] += 1
        bat, bowl = defaultdict(lambda: [0, 0, 0, 0, 0]), defaultdict(lambda: [0, 0, 0])
        for (inn, p) in m.order:             # at the crease counts as an innings, even without facing
            bat[(inn, p)]
        for i, inn in enumerate(m.card or []):
            for p, r, b, x4, x6, out in inn["bat"]:
                bat[(i, p)] = [r, b, int(out), x4, x6]
            for p, b, r, w in inn["bowl"]:
                bowl[(i, p)] = [b, r, w]
            for p, *got in inn["field"]:
                if p in side:
                    for f, n in zip(("ct", "st", "ro"), got):
                        T[p][key]["field"][f] += n
        for b in m.balls:
            x = bat[(b.inn, b.batter)]
            x[0] += b.runs; x[1] += b.faced; x[3] += b.runs == 4; x[4] += b.runs == 6
            if b.out:
                bat[(b.inn, b.out)][2] = 1
            y = bowl[(b.inn, b.bowler)]
            y[0] += b.legal; y[1] += b.charged; y[2] += b.bowler_wkt
            for h in b.hands:
                if h in side:
                    f = "st" if b.kind == "stumped" else "ro" if b.kind == "run out" else "ct" if b.kind in ("caught", "caught and bowled") else None
                    if f:
                        T[h][key]["field"][f] += 1
        for (_, p), (r, balls, out, x4, x6) in bat.items():
            if p in side:
                t = T[p][key]["bat"]
                t["i"] += 1; t["no"] += not out; t["r"] += r; t["b"] += balls; t["x4"] += x4; t["x6"] += x6
                t["h"] += r >= 100; t["f"] += 50 <= r < 100; t["hs"] = max(t["hs"], (r, not out))
        for (_, p), (balls, r, w) in bowl.items():
            if p in side:
                t = T[p][key]["bowl"]
                t["i"] += 1; t["b"] += balls; t["r"] += r; t["w"] += w; t["five"] += w >= 5
                t["bb"] = max(t["bb"], (w, -r)) if t["i"] > 1 else (w, -r)
    out = {}
    for p, comps in T.items():
        out[p] = {}
        for k, c in comps.items():
            a, b, f = c["bat"], c["bowl"], c["field"]
            out[p][k] = [c["m"], [a["i"], a["no"], a["r"], f"{a['hs'][0]}{'*' if a['hs'][1] else ''}" if a["i"] else "", a["b"], a["h"], a["f"], a["x4"], a["x6"]],
                         [b["i"], b["b"], b["r"], b["w"], f"{b['bb'][0]}/{-b['bb'][1]}" if b["i"] else "", b["five"]], [f["ct"], f["st"], f["ro"]]]
    return out
