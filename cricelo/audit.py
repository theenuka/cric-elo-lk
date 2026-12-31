"""Count everything again, straight from the raw files, and compare it with what the site shows.

Nothing here uses parse.py, so a mistake there shows up as a difference here.
"""
import json
from collections import Counter, defaultdict
from pathlib import Path

from .config import TOURNAMENTS

QUOTA = {"t20": 24, "od": 60}
BOWLERS = {"bowled", "caught", "caught and bowled", "lbw", "stumped", "hit wicket"}


def _innings(raw):
    return [i for i in raw.get("innings", []) if not i.get("super_over")]


def _total(inn):
    pen = inn.get("penalty_runs", {})
    return sum(d["runs"]["total"] for o in inn.get("overs", []) for d in o["deliveries"]) + pen.get("pre", 0) + pen.get("post", 0)


def _down(inn):
    return sum(w["kind"] not in ("retired hurt", "retired not out") for o in inn.get("overs", []) for d in o["deliveries"] for w in d.get("wickets", []))


def result(info, inns, fmt):
    """Does the scorecard add up to the stated result? None when it cannot be checked."""
    out, by = info.get("outcome", {}), info.get("outcome", {}).get("by", {})
    if out.get("method") or not out.get("winner") or len(inns) < 2:
        return None
    side = Counter()
    for i in inns:
        side[i["team"]] += _total(i)
    win, lose = out["winner"], next(t for t in info["teams"] if t != out["winner"])
    if "runs" in by:
        return side[win] - side[lose] == by["runs"]
    if "wickets" in by:
        return side[win] > side[lose] and 10 - _down(inns[-1]) - len(inns[-1].get("absent_hurt", [])) == by["wickets"]
    return None


def run(raw_dir, site_dir, cards=()):
    say, notes, games = [], defaultdict(list), defaultdict(list)
    bat, bowl, field = (defaultdict(Counter) for _ in range(3))
    names, checked, seen, sides, venues = defaultdict(set), Counter(), {}, defaultdict(Counter), Counter()
    for f in sorted(q for k in TOURNAMENTS for q in (Path(raw_dir) / k).glob("*.json")):
        raw = json.loads(f.read_text())
        info, (event, fmt) = raw["info"], TOURNAMENTS[f.parent.name]
        if f.stem in seen or info.get("gender") == "female":
            notes["file seen twice or women's match"].append(f.stem)
            continue
        seen[f.stem] = 1
        inns, reg = _innings(raw), info["registry"]["people"]
        tag = f"{f.stem} {info['dates'][0]} {' v '.join(info['teams'])}"
        games[(event, str(info["season"]))].append((info["dates"][0], info, inns))
        venues[info.get("venue")] += 1
        team = {n: t for t, ps in info["players"].items() for n in ps}
        for n in team:
            names[n].add(reg.get(n))
            if n not in reg:
                notes["player without an id"].append(f"{n} in {tag}")
        for t in info["teams"]:
            sides[t][f"{f.parent.name} {info['season']}"] += 1
            if len(info["players"].get(t, [])) < 11:
                notes["fewer than 11 in a side"].append(f"{t} {len(info['players'].get(t, []))}: {tag}")
        ok = result(info, inns, fmt)
        checked[{True: "adds up", False: "does not add up", None: "cannot be checked (draw, tie, no result, rain rule)"}[ok]] += 1
        if ok is False:
            notes["result does not match the scorecard"].append(f"{tag}: stated {json.dumps(info['outcome'])}, counted {[(i['team'], _total(i), _down(i)) for i in inns]}")
        for k in info.get("missing", []) if isinstance(info.get("missing"), list) else []:
            notes[f"source says missing: {k if isinstance(k, str) else next(iter(k))}"].append(tag)
        for no, i in enumerate(inns):
            if i.get("penalty_runs"):
                notes["penalty runs"].append(tag)
            if not i.get("overs"):
                notes["innings with no balls"].append(f"{i['team']}: {tag}")
            gone, prev, spell = set(), None, Counter()
            for o in i.get("overs", []):
                legal = [d for d in o["deliveries"] if not {"wides", "noballs"} & set(d.get("extras", {}))]
                if len(legal) != 6 and o is not i["overs"][-1]:
                    notes["over without six legal balls"].append(f"{len(legal)} in over {o['over'] + 1}: {tag}")
                for d in o["deliveries"]:
                    a, b, ex, r = d["batter"], d["bowler"], d.get("extras", {}), d["runs"]
                    if team.get(a) != i["team"] or team.get(b) in (None, i["team"]):
                        notes["player on the wrong side"].append(f"{a} / {b}: {tag}")
                    if a in gone:
                        notes["batted on after getting out"].append(f"{a}: {tag}")
                    if r["batter"] + r["extras"] != r["total"] or sum(ex.values()) != r["extras"]:
                        notes["ball that does not add up"].append(tag)
                    A, W = bat[(fmt, reg.get(a))], bowl[(fmt, reg.get(b))]
                    A["runs"] += r["batter"]
                    A["balls"] += "wides" not in ex
                    W["runs"] += r["batter"] + ex.get("wides", 0) + ex.get("noballs", 0)
                    W["balls"] += not {"wides", "noballs"} & set(ex)
                    spell[b] += not {"wides", "noballs"} & set(ex)
                    if len(d.get("wickets", [])) > 1:
                        notes["two wickets on one ball"].append(tag)
                    for w in d.get("wickets", []):
                        if w["kind"] in ("retired hurt", "retired not out"):
                            continue
                        gone.add(w["player_out"])
                        bat[(fmt, reg.get(w["player_out"]))]["outs"] += 1
                        W["wkts"] += w["kind"] in BOWLERS
                        who = [x["name"] for x in w.get("fielders", []) if x.get("name") and not x.get("substitute")] or ([b] if w["kind"] == "caught and bowled" else [])
                        for n in who:
                            if team.get(n) not in (None, i["team"]) and w["kind"] in ("caught", "caught and bowled", "stumped", "run out"):
                                field[(fmt, reg.get(n))]["st" if w["kind"] == "stumped" else "ro" if w["kind"] == "run out" else "ct"] += 1
            for b, n in spell.items():
                if n > QUOTA.get(fmt, 10 ** 6):
                    notes["bowler over the limit"].append(f"{b} {n} balls: {tag}")
            if _down(i) > 10:
                notes["more than ten wickets"].append(tag)
    pairs = Counter((d, frozenset(i["teams"]), e) for (e, _), v in games.items() for d, i, _ in v)
    notes["same teams twice on one day"] += [str(k) for k, n in pairs.items() if n > 1]
    notes["one name, two ids"] += [f"{n}: {sorted(map(str, ids))}" for n, ids in names.items() if len(ids) > 1]

    for m in cards:
        for inn in m.card:
            for p, r, b, _, _, out in inn["bat"]:
                if b or out:
                    bat[(m.fmt, p)].update(runs=r, balls=b, outs=int(out))
            for p, b, r, w in inn["bowl"]:
                bowl[(m.fmt, p)].update(runs=r, balls=b, wkts=w)
            for p, ct, st, ro in inn["field"]:
                field[(m.fmt, p)].update(ct=ct, st=st, ro=ro)

    # The site against the recount.
    P, off, cells = json.loads((Path(site_dir) / "players.json").read_text()), [], 0
    for p in P:
        for fmt, f in p["f"].items():
            for kind, mine, keys in (("bat", bat, ("runs", "balls", "outs")), ("bowl", bowl, ("runs", "balls", "wkts")), ("field", field, ("ct", "st", "ro"))):
                if kind not in f:
                    if kind != "field" and sum(mine[(fmt, p["id"])][k] for k in keys[:2]):
                        off.append(f"{p['name']} {fmt} {kind} is missing from the site")
                    continue
                for k in keys:
                    cells += 1
                    if f[kind]["st"][k] != mine[(fmt, p["id"])][k]:
                        off.append(f"{p['name']} {fmt} {kind} {k}: site {f[kind]['st'][k]}, files {mine[(fmt, p['id'])][k]}")
                    if sum(y[1][k] for y in f[kind]["yr"]) != f[kind]["st"][k]:
                        off.append(f"{p['name']} {fmt} {kind} {k}: the years do not add up to the career")

    say.append(f"{len(seen)} matches. Results: " + ", ".join(f"{n} {k}" for k, n in checked.most_common()))
    say.append(f"{cells} career figures on the site compared with a separate count from the files: {len(off)} differences")
    say += [f"  {x}" for x in off[:40]]
    say.append("\nSeasons")
    lead = lambda c, k: ", ".join(f"{n} {v}" for n, v in c.most_common(3))
    for (event, season), v in sorted(games.items()):
        v.sort(key=lambda x: (x[0], str(x[1].get("event", {}).get("stage", ""))))
        rb, wb = Counter(), Counter()
        for _, info, inns in v:
            for i in inns:
                for o in i.get("overs", []):
                    for d in o["deliveries"]:
                        rb[d["batter"]] += d["runs"]["batter"]
                        wb[d["bowler"]] += sum(w["kind"] in BOWLERS for w in d.get("wickets", []))
        last = v[-1][1]
        say.append(f"  {event} {season}: {len(v)} matches, {v[0][0]} to {v[-1][0]}; runs {lead(rb, 0)}; wickets {lead(wb, 0)}; last {last.get('event', {}).get('stage', '-')} {' v '.join(last['teams'])}: {last.get('outcome', {}).get('winner') or last.get('outcome', {}).get('eliminator') or last.get('outcome', {}).get('result')}")
    say.append("\nThings to look at")
    say += [f"  {k}: {len(v)}" + "".join(f"\n    {x}" for x in v[:12]) for k, v in sorted(notes.items()) if v] or ["  none"]
    say.append("\nTeams")
    say += [f"  {t}: " + ", ".join(f"{k} x{n}" for k, n in sorted(c.items())) for t, c in sorted(sides.items())]
    say.append("\nGrounds")
    say.append("  " + "; ".join(f"{v} {n}" for v, n in venues.most_common()))
    return "\n".join(say), off, notes
