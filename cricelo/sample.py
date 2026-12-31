"""Made-up clubs, made-up players, Cricsheet-shaped files.

Used for tests and for the preview site. Nobody in here is real. Every player has a
known hidden skill, so we can check that the engine finds the good ones.
"""
import json
import random
from datetime import date, timedelta
from pathlib import Path

CLUBS = ["Walawe SC", "Hiriketiya CC", "Ritigala CC", "Nilwala SC", "Beragala CC",
         "Kirinda Harbour SC", "Madu Ganga CC", "Dumbara Hills CC", "Kala Wewa SC", "Belihul Oya CC"]
FIRST = """Senuka Tharusha Ravindu Hasitha Nipun Dineth Akila Sadeesha Malith Yohan Kavindu Isuru Pasan Chamod
Thisara Lahiru Movin Oshan Navod Janith Shehan Dulaj Vimukthi Ashan Minod Sahan Roshen Hirun Tharindu Kaveen
Sithum Nadeesh Udesh Prabath Vihanga Imesh Gihan Sandun Dilum Asel""".split()
LAST = """Walawage Hiriketiyage Nilwalage Beralage Kirindage Madugange Dumbarage Kalawewage Belihulage Ritigalage
Mirissage Rumassalage Unawatunage Ahangamage Weligamage Polhenage Matarage Kosgodage Hikkaduwage Ambalange
Balapitige Benthotage Aluthgamage Beruwalage Kaluthotage Panadurage Moratuwage Ratmalage Dehiwalage Galkissage""".split()
GROUNDS = {"Walawe Ground": 0.92, "Hiriketiya Oval": 1.08, "Ritigala Park": 0.85, "Nilwala Riverside": 1.0,
           "Dumbara Hills Ground": 1.12, "Kala Wewa Stadium": 0.96}
OUT = ["caught"] * 11 + ["bowled"] * 4 + ["lbw"] * 3 + ["stumped"] + ["run out"] * 2


def players(rng):
    clubs, used = {}, set()
    for c in CLUBS:
        squad = []
        for i in range(15):
            while True:
                n = f"{rng.choice(FIRST)} {rng.choice(LAST)}"
                if n not in used:
                    used.add(n)
                    break
            role = "bat" if i < 6 else "all" if i < 9 else "bowl"
            bat = rng.gauss({"bat": .55, "all": .1, "bowl": -1.25}[role], .42)
            bowl = rng.gauss({"bat": -1.3, "all": 0.0, "bowl": .45}[role], .42)
            squad.append(dict(name=n, id=f"s{len(used):03d}", role=role, bat=bat, bowl=bowl, wk=i == 3, hands=rng.lognormvariate(0, .45)))
        clubs[c] = squad
    return clubs


def catcher(rng, kind, side, bowler):
    keep = next((p for p in side if p["wk"]), side[0])
    if kind == "stumped" or (kind == "caught" and rng.random() < .27):
        return dict(fielders=[dict(name=keep["name"])])
    if kind in ("caught", "run out"):
        rest = [p for p in side if p is not keep and (kind == "run out" or p is not bowler)]
        who = rng.choices(rest, [p["hands"] for p in rest])[0]
        return dict(fielders=[dict(name=who["name"])] + ([dict(name=keep["name"])] if kind == "run out" and rng.random() < .5 else []))
    return {}


def innings(rng, fmt, bats, bowls, ground, target, max_overs):
    order = sorted(bats, key=lambda p: -p["bat"] + rng.gauss(0, .15))
    attack = sorted(bowls, key=lambda p: -p["bowl"] + rng.gauss(0, .15))[:7 if fmt == "fc" else 6]
    quota = {"t20": 4, "od": 10, "fc": 999}[fmt]
    used, overs, score, wk = {}, [], 0, 0
    s, ns, nxt, prev = order[0], order[1], 2, None
    seen = {s["id"]: 0, ns["id"]: 0}
    for o in range(max_overs):
        pool = [p for p in attack if p is not prev and used.get(p["id"], 0) < quota] or attack
        b = rng.choices(pool, [2.2 ** (-attack.index(p) * .55) for p in pool])[0]
        prev = b
        used[b["id"]] = used.get(b["id"], 0) + 1
        dl, legal = [], 0
        tempo = {"t20": (1.18, 1.05, 1.42), "od": (.78, .74, 1.15), "fc": (.5,) * 3}[fmt]
        ph = 0 if o < {"t20": 6, "od": 10, "fc": 1}[fmt] else 1 if o < {"t20": 15, "od": 40, "fc": 999}[fmt] else 2
        while legal < 6 and wk < 10 and (target is None or score < target):
            edge = s["bat"] - b["bowl"] * .85
            mean = tempo[ph] * ground * max(.2, 1 + .28 * edge)
            pw = {"t20": .056, "od": .034, "fc": .0172}[fmt] * (1.35 if ph == 2 else 1) * max(.25, 1 - .42 * edge) / ground ** .5
            if seen[s["id"]] < 8:
                pw *= 1.25
            d = dict(batter=s["name"], bowler=b["name"], non_striker=ns["name"])
            x = rng.random()
            if x < (.03 if fmt != "fc" else .006):
                d["extras"], d["runs"] = {"wides": 1}, dict(batter=0, extras=1, total=1)
                score += 1
                dl.append(d)
                continue
            legal += 1
            seen[s["id"]] += 1
            if rng.random() < pw:
                kind, who = rng.choice(OUT), s
                if kind == "run out" and rng.random() < .5:
                    who = ns
                d["runs"], d["wickets"] = dict(batter=0, extras=0, total=0), [dict(kind=kind, player_out=who["name"], **catcher(rng, kind, bowls, b))]
                wk += 1
                dl.append(d)
                if wk < 10:
                    new = order[nxt]
                    nxt += 1
                    seen[new["id"]] = 0
                    if who is s:
                        s = new
                    else:
                        ns = new
                continue
            m = mean / 1.18
            r = rng.choices([0, 1, 2, 3, 4, 6], [max(.05, .9 - .5 * m), .38, .065, .006, .125 * m ** 1.25, .05 * m ** 2])[0]
            score += r
            d["runs"] = dict(batter=r, extras=0, total=r)
            dl.append(d)
            if r % 2:
                s, ns = ns, s
        overs.append(dict(over=o, deliveries=dl))
        s, ns = ns, s
        if wk >= 10 or (target is not None and score >= target):
            break
    return overs, score, wk


def write(folder, seed=11, today=date(2026, 12, 27)):
    rng = random.Random(seed)
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    clubs = players(rng)
    truth = {p["id"]: p for sq in clubs.values() for p in sq}
    n = 0
    plan = [("mct", "t20", today - timedelta(days=d)) for d in (960, 600, 235, 20)]
    plan += [("mcl", "od", today - timedelta(days=d)) for d in (820, 460, 95)]
    plan += [("mlt", "fc", today - timedelta(days=d)) for d in (700, 330, 60)]
    for event, fmt, start in plan:
        pairs = [(a, b) for i, a in enumerate(CLUBS) for b in CLUBS[i + 1:]]
        rng.shuffle(pairs)
        for p in truth.values():
            p["bat"] += rng.gauss(0, .10)
            p["bowl"] += rng.gauss(0, .10)
        rounds = 5 if fmt != "fc" else 5
        for k, (a, b) in enumerate(pairs):
            day = start + timedelta(days=(k // rounds) * (2 if fmt != "fc" else 6))
            if day > today:
                continue
            venue, g = rng.choice(list(GROUNDS.items()))
            xi = {}
            for t in (a, b):
                sq = sorted(clubs[t], key=lambda p: -max(p["bat"], p["bowl"]) - 5 * p["wk"] + rng.gauss(0, .55))
                xi[t] = sorted(sq, key=lambda p: p["role"] == "bowl")[:5] + sorted(
                    [p for p in sq if p not in sorted(sq, key=lambda p: p["role"] == "bowl")[:5]],
                    key=lambda p: -p["bowl"] + rng.gauss(0, .3))[:6]
            t1, t2 = rng.sample((a, b), 2)
            inn, winner, by = [], None, {}
            N = {"t20": 20, "od": 50, "fc": 95}[fmt]
            if fmt != "fc":
                o1, s1, _ = innings(rng, fmt, xi[t1], xi[t2], g, None, N)
                o2, s2, w2 = innings(rng, fmt, xi[t2], xi[t1], g, s1 + 1, N)
                inn = [dict(team=t1, overs=o1), dict(team=t2, overs=o2, target=dict(runs=s1 + 1, overs=N))]
                winner = t2 if s2 > s1 else t1 if s1 > s2 else None
                by = dict(wickets=10 - w2) if s2 > s1 else dict(runs=s1 - s2)
            else:
                tot = {t1: 0, t2: 0}
                for q, (x, y) in enumerate([(t1, t2), (t2, t1), (t1, t2), (t2, t1)]):
                    target = tot[t1] - tot[t2] + 1 if q == 3 else None
                    if target is not None and target <= 0:
                        winner, by = t2, dict(innings=1, runs=tot[t2] - tot[t1])
                        break
                    o, sc, wk = innings(rng, fmt, xi[x], xi[y], g * (1 - .04 * q), target, N if q < 2 else 75)
                    tot[x] += sc
                    inn.append(dict(team=x, overs=o))
                    if q == 3:
                        winner = t2 if sc >= target else t1 if wk == 10 else None
                        by = dict(wickets=10 - wk) if sc >= target else dict(runs=target - 1 - sc)
            n += 1
            info = dict(dates=[day.isoformat()], event=dict(name=event), gender="male", venue=venue,
                        season=str(start.year), teams=[t1, t2], outcome=dict(winner=winner, by=by) if winner else dict(result="draw" if fmt == "fc" else "tie"),
                        players={t: [p["name"] for p in xi[t]] for t in (t1, t2)},
                        registry=dict(people={p["name"]: p["id"] for t in xi.values() for p in t}))
            (folder / event).mkdir(exist_ok=True)
            (folder / event / f"sample{n:04d}.json").write_text(json.dumps(dict(info=info, innings=inn)))
    return truth, n
