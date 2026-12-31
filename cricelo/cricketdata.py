"""Newer first-class scorecards from cricketdata.org, for matches Cricsheet has not released yet.

Needs a free key in the CRICKETDATA_KEY secret (Settings > Secrets and variables > Actions).
Without one this step does nothing. The free plan allows 100 requests a day.
"""
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import date, datetime, timezone
from difflib import SequenceMatcher
from pathlib import Path

from .cards import plain, problems

API = os.environ.get("CRICKETDATA_URL", "https://api.cricapi.com/v1")
SEARCH = ("Major League", "Major Club", "SLC", "Lanka", "Tournament 2026", "4-day")
SERIES = re.compile(r"major (league (tournament|4)|club)|4-day (league|tournament)", re.I)
MOST = 40       # scorecards in one run


class Quota(Exception):
    pass


def ask(key, path, **q):
    url = f"{API}/{path}?" + urllib.parse.urlencode({"apikey": key, "offset": 0, **q})
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "cric-elo-lk"}), timeout=60) as r:
            got = json.loads(r.read())
    except urllib.error.HTTPError as err:
        raise Quota(f"{path}: HTTP {err.code}") from None       # never print the address, it holds the key
    if got.get("status") != "success":
        raise Quota(f"{path}: {got.get('reason') or got.get('status')}")
    return got.get("data") or []


def club(name, clubs):
    """'Colts Cricket Club Inning 1' or 'Colts CC' -> the club as Cricsheet writes it."""
    n = plain(re.sub(r"\s+inning.*$", "", name, flags=re.I)).replace(" and ", " ")
    best = max(((SequenceMatcher(None, n, plain(x).replace(" and ", " ")).ratio(), c) for c, v in clubs.items() for x in (c, v.get("nick", c))), default=(0, None))
    return best[1] if best[0] >= .86 else None


def balls(overs):
    whole, _, part = str(overs).partition(".")
    return int(whole or 0) * 6 + int(part or 0)


def card(raw, clubs, day):
    """Their scorecard -> ours. None when it is not a finished match between two clubs we know."""
    teams = [club(t, clubs) for t in raw.get("teams", [])]
    if len(teams) != 2 or None in teams or teams[0] == teams[1]:
        return None
    inns = []
    for k, s in enumerate(raw.get("scorecard") or []):
        t = club(s.get("inning", ""), clubs)
        if t not in teams:
            return None
        bat = []
        for x in s.get("batting", []):
            how = (x.get("dismissal-text") or x.get("dismissal") or "").strip().lower()
            if how.startswith(("did not bat", "absent")):
                continue
            out = bool(how) and not how.startswith(("not out", "batting", "retired hurt", "retired not"))
            bat.append([x["batsman"]["name"], int(x.get("r") or 0), int(x.get("b") or 0), int(x.get("4s") or 0), int(x.get("6s") or 0), int(out)])
        bowl = [[x["bowler"]["name"], balls(x.get("o") or 0), int(x.get("r") or 0), int(x.get("w") or 0)] for x in s.get("bowling", [])]
        field = {x["catcher"]["name"]: [int(x.get("catch") or 0) + int(x.get("cb") or 0), int(x.get("stumped") or 0), int(x.get("runout") or 0)]
                 for x in s.get("catching", []) if (x.get("catcher") or {}).get("name")}
        total = (raw.get("score") or [{}] * (k + 1))[k] if k < len(raw.get("score") or []) else {}
        w = sum(b[5] for b in bat)
        inns.append(dict(t=teams.index(t), r=int(total.get("r") or sum(b[1] for b in bat)), w=int(total.get("w") or w), bat=bat, bowl=bowl, field=field))
    tot = defaultdict(int)
    for i in inns:
        tot[i["t"]] += i["r"]
    for k, i in enumerate(inns[:-1]):
        i["dec"] = i["w"] < 10
    won = club(raw.get("matchWinner") or "", clubs) if raw.get("matchWinner") else None
    res = raw.get("status") or ("Match drawn" if not won else f"{won} won")
    for t in raw.get("teams", []):
        res = res.replace(t, club(t, clubs))
    return dict(id="cd-" + raw["id"][:8], d=raw.get("date") or day, f="fc", e="Major League", v=raw.get("venue") or "", t=teams,
                won=won if won in teams else None, res=res, src="cricketdata.org", i=inns)


def update(folder, matches, clubs, get=None):
    """Save every finished first-class club match that Cricsheet does not have. Returns how many are new."""
    key = os.environ.get("CRICKETDATA_KEY")
    if not key and not get:
        print("No CRICKETDATA_KEY, so no newer scorecards were looked for")
        return 0
    if os.environ.get("GITHUB_EVENT_NAME") == "schedule" and datetime.now(timezone.utc).hour not in (17, 18, 19):
        print("Newer scorecards are looked for once a day")
        return 0
    get = get or (lambda path, **q: ask(key, path, **q))
    folder, last = Path(folder), max(m.date for m in matches if m.fmt == "fc")
    folder.mkdir(parents=True, exist_ok=True)
    have = [(frozenset(m.teams), date.fromisoformat(m.date)) for m in matches if m.fmt == "fc"]
    done, new, seen = {p.stem for p in folder.glob("*.json")}, 0, {}
    try:
        for word in SEARCH:
            found = get("series", search=word)
            for s in found:
                if SERIES.search(s.get("name", "")):
                    seen[s["id"]] = s
            if seen:
                break
            print(f"  '{word}': {len(found)} series" + "".join(f"\n    {s.get('name')} | {s.get('startDate')} to {s.get('endDate')} | {s.get('test')} first-class or Test" for s in found[:12]))
        if not seen:        # is any Sri Lankan club playing in what they list today?
            now = get("currentMatches")
            print(f"  current matches: {len(now)}" + "".join(f"\n    {m.get('name')} | {m.get('matchType')} | {m.get('date')}" for m in now[:25]))
        print(f"cricketdata.org: {len(seen)} matching series" + "".join(f"\n  {s['name']} ({s.get('startDate')} to {s.get('endDate')}, {s.get('matches')} matches)" for s in seen.values()))
        todo = []
        for sid in seen:
            for m in (get("series_info", id=sid) or {}).get("matchList", []):
                day = (m.get("date") or "")[:10]
                teams = frozenset(club(t, clubs) for t in m.get("teams", []))
                if not day or day <= last or not m.get("matchEnded") or "cd-" + m["id"][:8] in done or None in teams or len(teams) != 2:
                    continue
                if (m.get("matchType") or "test").lower() in ("odi", "t20", "t20i", "t10") or any(t == teams and abs((d - date.fromisoformat(day)).days) <= 3 for t, d in have):
                    continue
                todo.append((day, m["id"]))
        print(f"  {len(todo)} finished first-class matches to fetch")
        for day, mid in sorted(todo)[:MOST]:
            c = card(get("match_scorecard", id=mid), clubs, day)
            wrong = problems(c) if c else ["clubs not recognised"]
            if wrong:
                print(f"  left out {day} {' v '.join(c['t']) if c else mid}: {'; '.join(wrong)}")
                continue
            (folder / f"{c['id']}.json").write_text(json.dumps(c, ensure_ascii=False, separators=(",", ":")))
            new += 1
    except Quota as err:
        print(f"cricketdata.org said no ({err}). Trying again next time.")
    print(f"  {new} new scorecards")
    return new
