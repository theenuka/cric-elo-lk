"""Stop bad data from reaching the public site."""
import json
from pathlib import Path

from .config import MAX_TOP10_CHANGES, MAX_JUMP


def top10(players):
    out = {}
    for p in players:
        for fmt, f in p["f"].items():
            for kind, x in f.items():
                if x.get("rk") and x["rk"] <= 10:
                    out.setdefault(f"{fmt}/{kind}", set()).add(p["id"])
    return out


def scorecards(matches):
    bad = []
    for m in matches:
        for i, (team, runs, wkts, _) in enumerate(m.scores):
            if wkts > 10:
                bad.append(f"{m.id}: {team} lost {wkts} wickets")
        if len(m.teams) != 2:
            bad.append(f"{m.id}: {len(m.teams)} teams")
    return bad


def compare(old_dir, new_dir):
    old_p, new_p = Path(old_dir) / "players.json", Path(new_dir) / "players.json"
    if not old_p.exists():
        return []
    old, new = json.loads(old_p.read_text()), json.loads(new_p.read_text())
    seen, bad = {p["id"]: p for p in old}, []
    for p in new:
        if p["name"].startswith("name:") or p["id"].startswith("name:"):
            bad.append(f"No Cricsheet ID for {p['name']}")
        for fmt, f in p["f"].items():
            for kind, x in f.items():
                was = seen.get(p["id"], {}).get("f", {}).get(fmt, {}).get(kind)
                # A player who has had three more innings may move three times as far.
                if was and x.get("rk") and was.get("rk") and abs(x["p"] - was["p"]) > MAX_JUMP * max(1, x.get("st", {}).get("inn", 1) - was.get("st", {}).get("inn", 1)):
                    bad.append(f"{p['name']} {fmt}/{kind}: {was['p']} -> {x['p']}")
    games = [sum(json.loads((Path(d) / "site.json").read_text())["meta"]["matches"].values()) for d in (old_dir, new_dir)]
    allowed = MAX_TOP10_CHANGES + max(0, games[1] - games[0]) // 10
    a, b = top10(old), top10(new)
    for k in a:
        n = len(a[k] - b.get(k, set()))
        if n > allowed:
            bad.append(f"Top 10 {k}: {n} players replaced in one update")
    return bad
