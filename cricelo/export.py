"""Turn ratings into the small JSON files the site reads."""
import hashlib
import json
import re
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from . import records
from . import results as R
from .config import FIELD_MIN, FORMATS, LPL, WICKET_SHARE

# Plain tags to tell clubs apart in a table. Real club colours go in clubs.json.
PALETTE = ["#0F4C81", "#8A1538", "#007A78", "#5B2A86", "#B85C00", "#2E6B34", "#C8371F", "#3C4A52", "#B0327A", "#6B5B00",
           "#2369B8", "#7A3E1D", "#4B6E8E", "#9A8200", "#1C2E5A", "#5E8C31"]


def short_name(name, taken):
    """Three or four letters, never the same for two clubs."""
    w = [x for x in re.findall(r"[A-Za-z]+", name) if x.lower() not in ("and", "of", "the")]
    first = w[0].upper()
    for s in ("".join(x[0] for x in w).upper()[:4], first[:3], first[:4], first[:5], first[:2] + w[-1][0].upper(), first[:3] + "2"):
        if len(s) > 1 and s not in taken:
            return s
    return first


def slugify(n):
    return re.sub(r"[^a-z0-9]+", "-", n.lower()).strip("-")


def stats(kind, rows):
    inn = len(rows)
    runs = sum(r["runs"] for r in rows)
    balls = sum(r["balls"] for r in rows)
    if kind == "bat":
        outs = sum(r["out"] for r in rows)
        top = max(rows, key=lambda r: (r["runs"], not r["out"]))
        return dict(inn=inn, runs=runs, balls=balls, outs=outs, hs=f"{top['runs']}{'' if top['out'] else '*'}",
                    f50=sum(50 <= r["runs"] < 100 for r in rows), f100=sum(r["runs"] >= 100 for r in rows),
                    f4=sum(r["f4"] for r in rows), f6=sum(r["f6"] for r in rows))
    if kind == "field":
        return dict(inn=inn, ct=sum(r["ct"] for r in rows), st=sum(r["st"] for r in rows), ro=sum(r["ro"] for r in rows))
    w = sum(r["wkts"] for r in rows)
    top = max(rows, key=lambda r: (r["wkts"], -r["runs"]))
    return dict(inn=inn, runs=runs, balls=balls, wkts=w, best=f"{top['wkts']}/{top['runs']}",
                w3=sum(r["wkts"] >= 3 for r in rows), w5=sum(r["wkts"] >= 5 for r in rows))


def figures(kind, r):
    if kind == "bat":
        return f"{r['runs']}{'' if r['out'] else '*'} ({r['balls']})"
    if kind == "field":
        return ", ".join(f"{r[k]} {t}" for k, t in (("ct", "ct"), ("st", "st"), ("ro", "run out")) if r[k]) or "0"
    return f"{r['wkts']}/{r['runs']}"


def key_innings(kind, rows, up):
    """The innings behind the week's move: best if the rating rose, worst if it fell."""
    r = (max if up else min)(rows, key=lambda r: r["v"])
    return f"{figures(kind, r)} v {next(t for t in r['m'].teams if t != r['team'])}"


def locals_(matches, people):
    """Who the site is about: anyone who has played for a Sri Lankan club, plus the Sri Lankans in
    people.json who have only been seen in the LPL. Overseas LPL players still count as opponents."""
    club = {p for m in matches if m.event != LPL for ps in m.squads.values() for p in ps}
    return {p for p in club if not people.get(p, {}).get("overseas")} | {p for p, x in people.items() if x.get("local")}


def scorecards(ratings, team_no, names, show, keep=60):
    """The most recent matches with every player's rating after it."""
    all_m = sorted((m for r in ratings.values() for m in r.matches), key=lambda m: (m.date, m.id))[-keep:]
    out = []
    for m in reversed(all_m):
        rt, inns = ratings[m.fmt], []
        rows = [r for r in rt.perf if r["m"] is m]
        seq = {}
        for ln_kind in ("bat", "bowl"):
            tab = rt.lines[ln_kind]
            for pid in {r["pid"] for r in rows if r["kind"] == ln_kind}:
                h = tab[pid].hist
                for i, x in enumerate(h):
                    if x[2]["m"] is m:
                        seq[(ln_kind, pid, x[2]["inn"])] = (round(x[1]), round(x[1] - (h[i - 1][1] if i else 0)))
        for team, runs, wkts, balls, i, dec in m.scores:
            if not balls and not runs:
                continue            # forfeited
            bat = sorted((r for r in rows if r["kind"] == "bat" and r["inn"] == i), key=lambda r: m.order.get((i, r["pid"]), 99))
            bowl = [r for r in rows if r["kind"] == "bowl" and r["inn"] == i]
            inns.append(dict(t=team_no(team), r=runs, w=wkts, b=balls, **(dict(dec=1) if dec else {}),
                             bat=[[r["pid"], r["runs"], r["balls"], r["f4"], r["f6"], int(r["out"]), *seq[("bat", r["pid"], i)]] for r in bat],
                             bowl=[[r["pid"], r["balls"], r["runs"], r["wkts"], *seq[("bowl", r["pid"], i)]] for r in bowl]))
        guests = {r[0]: names[r[0]] for x in inns for k in ("bat", "bowl") for r in x[k] if r[0] not in show}
        out.append(dict(id=slugify(m.id), n=guests, d=m.date, f=m.fmt, e=m.event, v=m.venue, t=[team_no(t) for t in m.teams],
                        won=team_no(m.winner) if m.winner else None, res=m.result, i=inns))
    return out


def build(ratings, names, clubs, photos, sample, out, people=None, newer=(), abroad=(), careers=None):
    people = people or {}
    every = [m for r in ratings.values() for m in r.matches]
    show = locals_(every, people)
    last = max(m.date for m in every)
    since = (date.fromisoformat(last) - timedelta(days=6)).isoformat()
    P, club_of, lpl_of = {}, {}, {}
    for rt in ratings.values():
        for m in rt.matches:
            seen_in = lpl_of if m.event == LPL else club_of
            for t, ps in m.squads.items():
                for p in ps:
                    if seen_in.get(p, ("",))[0] <= m.date:
                        seen_in[p] = (m.date, t)
    for pid, x in people.items():       # moves we know of before the first match for the new club
        if x.get("club") and club_of.get(pid, ("",))[0] < x["club"][1]:
            club_of[pid] = (x["club"][1], x["club"][0])
    used = {}

    def rec(pid):
        if pid not in P:
            full = people.get(pid, {}).get("name", names[pid])
            s = slugify(full)
            used[s] = used.get(s, 0) + 1
            if used[s] > 1:
                s += f"-{used[s]}"
            P[pid] = dict(id=pid, slug=s, name=full, club=(club_of.get(pid) or lpl_of.get(pid) or ("", ""))[1], f={})
            if full != names[pid]:
                P[pid]["alt"] = names[pid]
            if pid in photos:
                P[pid]["photo"] = photos[pid]
        return P[pid]

    teams = []

    def team_no(t):
        if t not in teams:
            teams.append(t)
        return teams.index(t)

    movers, h2h = [], []
    for fmt, rt in ratings.items():
        rows = defaultdict(list)
        for r in rt.perf:
            rows[(r["kind"], r["pid"])].append(r)
        phase = defaultdict(lambda: defaultdict(lambda: [0, 0, 0]))
        duel = defaultdict(lambda: [0, 0, 0])
        for m in rt.matches:
            for b in m.balls:
                ph = rt.ctx.phase(b)
                a = phase[("bat", b.batter)][ph]
                a[0] += b.runs; a[1] += b.faced; a[2] += b.out == b.batter
                a = phase[("bowl", b.bowler)][ph]
                a[0] += b.charged; a[1] += b.legal; a[2] += b.bowler_wkt
                d = duel[(b.batter, b.bowler)]
                d[0] += b.faced; d[1] += b.runs; d[2] += b.bowler_wkt
        h2h += [[fmt, a, b, *v] for (a, b), v in duel.items() if v[0] >= 12 and a in show and b in show]
        for kind in ("bat", "bowl", "field"):
            need = rt.need(kind)
            tab = {p: ln for p, ln in rt.lines[kind].items() if p in show}
            now = {p: rt.now(kind, p) for p in tab}
            ok = [p for p in tab if rt.ranked(kind, p, last) and now[p] >= 50]
            then = {p: rt.at(kind, p, since) for p in tab}
            rank = {p: i + 1 for i, p in enumerate(sorted(ok, key=lambda p: -now[p]))}
            was_ok = [p for p in ok if sum(r["m"].date < since for r in rows[(kind, p)]) >= need]
            prev = {p: i + 1 for i, p in enumerate(sorted(was_ok, key=lambda p: -then[p]))}
            for pid, ln in tab.items():
                rs = rows[(kind, pid)]
                if kind == "bat" and sum(r["balls"] for r in rs) == 0:
                    continue
                recent = [r for r in rs if r["m"].date >= since]
                year = [r for r in rs if r["m"].date > (date.fromisoformat(rt.day) - timedelta(days=365)).isoformat()]
                h = ln.hist[-(20 if kind == "field" else 30):]
                top = max(ln.hist, key=lambda x: x[1])
                years = sorted({r["m"].date[:4] for r in rs}, reverse=True)
                e = dict(p=round(now[pid]), rk=rank.get(pid), pr=prev.get(pid),
                         mv=round(now[pid] - then[pid]) if recent and pid in prev else 0,
                         peak=[round(top[1]), top[0], team_no(next(t for t in top[2]["m"].teams if t != top[2]["team"]))], st=stats(kind, rs),
                         y1=stats(kind, year) if year else None,
                         yr=[[y, stats(kind, [r for r in rs if r["m"].date[:4] == y])] for y in years],
                         ph=[] if kind == "field" else [phase[(kind, pid)][i] for i in range(4 if fmt == "fc" else 3)],
                         h=[[d, round(v), team_no(next(t for t in r["m"].teams if t != r["team"])), figures(kind, r)] for d, v, r in h])
                rec(pid)["f"].setdefault(fmt, {})[kind] = e
                if kind != "field" and recent and pid in prev and pid in rank:
                    movers.append(dict(id=pid, fmt=fmt, kind=kind, mv=e["mv"], p=e["p"], rk=rank[pid],
                                       pr=prev[pid], did=key_innings(kind, recent, e["mv"] >= 0)))
        both = [p for p in P if {"bat", "bowl"} <= set(P[p]["f"].get(fmt, {}))
                and P[p]["f"][fmt]["bat"]["rk"] and P[p]["f"][fmt]["bowl"]["rk"]]
        idx = {p: P[p]["f"][fmt]["bat"]["p"] * P[p]["f"][fmt]["bowl"]["p"] / 1000 for p in both}
        for i, p in enumerate(sorted(idx, key=lambda p: -idx[p])):
            P[p]["f"][fmt]["all"] = dict(p=round(idx[p]), rk=i + 1)

    rec_of = records.tally([*every, *abroad], show)
    for p in P.values():
        p["rec"] = rec_of.get(p["id"], {})
        if p["id"] in (careers or {}):
            p["tot"] = careers[p["id"]]
        p["wk"] = int(any(p["id"] in r.keepers for r in ratings.values()))
        t = max(p["f"].values(), key=lambda f: max(f.get(k, {}).get("p", 0) for k in ("bat", "bowl")))
        a, b = t.get("bat", {}).get("p", 0), t.get("bowl", {}).get("p", 0)
        p["role"] = "none" if not any(k in f for f in p["f"].values() for k in ("bat", "bowl")) else "all" if min(a, b) > 0.5 * max(a, b) and min(a, b) > 150 else "bat" if a >= b else "bowl"

    used_clubs = sorted({t for _, t in club_of.values()})
    C = []
    year_ago = (date.fromisoformat(last) - timedelta(days=365)).isoformat()
    for i, n in enumerate(used_clubs):
        c = clubs.get(n, {})
        past = [(m.date, m.winner) for m in every if n in m.teams and m.date > year_ago]
        past += [(m["to"], m.get("won")) for m in newer if n in m["t"] and m["i"]]
        res = ["W" if w == n else "L" if w else "D" for _, w in sorted(past, key=lambda x: x[0])]
        C.append(dict(name=n, w=res.count("W"), l=res.count("L"), d=res.count("D"), last=res[-5:], slug=slugify(n), nick=c.get("nick", n), short=c.get("short") or short_name(n, {x["short"] for x in C}),
                      main=c.get("main", PALETTE[i % len(PALETTE)]), trim=c.get("trim", "#FFFFFF")))
    # League teams get a tag too, newest first so current sides keep the natural letters.
    seen = {t: m.date for r in ratings.values() for m in r.matches if m.event == LPL for t in m.teams}
    L = []
    for i, n in enumerate(sorted(seen, key=lambda t: (seen[t], t), reverse=True)):
        c = clubs.get(n, {})
        L.append(dict(name=n, slug="", short=c.get("short") or short_name(n, {x["short"] for x in C + L}), main=c.get("main", PALETTE[-1 - i % len(PALETTE)])))
    rt = ratings.get("t20") or next(iter(ratings.values()))
    ball = dict(price=[[round(WICKET_SHARE * float(rt.ctx.togo[w][20 - o] - rt.ctx.togo[w + 1][20 - o]), 2) for o in range(20)]
                       for w in range(10)], bat=[list(map(float, rt.ctx.exp_bat[i])) for i in range(3)],
                bowl=[list(map(float, rt.ctx.exp_bowl[i])) for i in range(3)]) if rt.fmt == "t20" else None
    cards = scorecards(ratings, team_no, names, show)
    queue = [dict(d=m["d"], to=m["to"], f=m["f"], e=m["e"], v=m.get("v", ""), t=[team_no(t) for t in m["t"]], won=team_no(m["won"]) if m.get("won") else None,
                  res=R.line(m), src=m["src"], i=[dict(t=team_no(m["t"][k]), r=r, w=w, **(dict(dec=1) if dec else {})) for k, (r, w, dec) in ((k, R.side(s)) for k, s in m["i"])])
             for m in newer]
    sig = hashlib.sha1((" ".join(sorted(f"{m.id}:{len(m.balls)}:{m.scores}" for m in every)) + json.dumps(queue) + f"{len(abroad)}{max((m.date for m in abroad), default='')}" + (json.dumps(careers, sort_keys=True) if careers else "")).encode()).hexdigest()[:12]
    meta = dict(sample=sample, sig=sig, built=datetime.now(timezone.utc).isoformat(timespec="seconds"), teams=teams, last=last, since=since, upto={f: r.day for f, r in ratings.items()},
                matches={f: len(r.matches) for f, r in ratings.items()},
                events=sorted({m.event for r in ratings.values() for m in r.matches}),
                balls=sum(len(m.balls) for r in ratings.values() for m in r.matches),
                need=dict(play=FORMATS["t20"]["min_innings"], field=FIELD_MIN), half=FORMATS["t20"]["half_life"], ball=ball)
    movers.sort(key=lambda m: -m["mv"])
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    meta["nick"] = [clubs.get(t, {}).get("nick", t) for t in teams]
    line = lambda xs: "[\n" + ",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":")) for x in xs) + "\n]\n"
    (out / "players.json").write_text(line(sorted(P.values(), key=lambda p: p["slug"])))
    (out / "matches.json").write_text(line(cards))
    (out / "duels.json").write_text(line(h2h))
    (out / "site.json").write_text(json.dumps(dict(meta=meta, clubs=C, league=L, movers=movers, waiting=queue), ensure_ascii=False, indent=0))
    return P, meta, movers
