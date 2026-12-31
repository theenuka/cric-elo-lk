"""Matches that have been played but whose ball-by-ball data is not out yet.

results.json holds only the score and the result. They show on the site straight away, marked
as not rated, and make way for the full scorecard once Cricsheet releases the match.
"""
import json
import sys
from datetime import date
from pathlib import Path

FMT = ("t20", "od", "fc")


def side(text):
    """'612/6d' -> (612, 6, True), '129' -> (129, 10, False), '100/9d' -> (100, 9, True)."""
    dec = text.endswith("d")
    runs, _, wkts = text.rstrip("d").partition("/")
    return int(runs), int(wkts) if wkts else 10, dec


def line(m):
    n = lambda k, w: f"{k} {w}{'' if k == 1 else 's'}"
    if not m.get("won"):
        return m.get("note") or ("Match drawn" if m["f"] == "fc" else "No result")
    how, k = m["by"]
    return f"{m['won']} won by " + (f"an innings and {n(k, 'run')}" if how == "innings" else n(k, how[:-1])) + (" (DLS)" if m.get("dls") else "")


def problems(m, clubs):
    """Everything that cannot be true about one entry."""
    bad, tag = [], f"{m.get('d')} {' v '.join(m.get('t', []))}"
    try:
        date.fromisoformat(m["d"]), date.fromisoformat(m["to"])
        if m["to"] < m["d"]:
            bad.append("ends before it starts")
        if m["f"] not in FMT:
            bad.append("unknown format")
        if len(m["t"]) != 2 or m["t"][0] == m["t"][1]:
            bad.append("needs two teams")
        bad += [f"unknown club {t!r}" for t in m["t"] if t not in clubs]
        if not str(m.get("src", "")).startswith("https://"):
            bad.append("needs a source link")
        tot, inns = {t: 0 for t in m["t"]}, [(m["t"][k], *side(s)) for k, s in m["i"]]
        for t, r, w, _ in inns:
            tot[t] += r
            if w > 10:
                bad.append("more than ten wickets")
        if m.get("won"):
            other = next(t for t in m["t"] if t != m["won"])
            how, k = m["by"]
            lead = tot[m["won"]] - tot[other]
            if m.get("dls"):
                pass
            elif how in ("runs", "innings"):
                if lead != k:
                    bad.append(f"the scores give a margin of {lead} runs, not {k}")
                if how == "innings" and sum(x[0] == m["won"] for x in inns) != 1:
                    bad.append("an innings win needs the winner to bat once")
            elif lead <= 0 or 10 - next(x for x in reversed(inns) if x[0] == m["won"])[2] != k:
                bad.append("the scores do not give that many wickets in hand")
    except (KeyError, ValueError, StopIteration, TypeError) as err:
        bad.append(f"cannot be read ({err!r})")
    return [f"{tag}: {b}" for b in bad]


def load(path, clubs):
    data = json.loads(Path(path).read_text()) if Path(path).exists() else []
    bad = [p for m in data for p in problems(m, clubs)]
    keys = [(m.get("d"), m.get("f"), frozenset(m.get("t", []))) for m in data]
    bad += [f"{k[0]}: {' v '.join(sorted(k[2]))} is there twice" for k in set(keys) if keys.count(k) > 1]
    if bad:
        sys.exit("results.json:\n- " + "\n- ".join(sorted(bad)))
    return data


def waiting(data, matches):
    """Leave out what has since arrived with ball-by-ball data."""
    have = [(m.fmt, frozenset(m.teams), date.fromisoformat(m.date)) for m in matches]
    out = []
    for m in data:
        day = date.fromisoformat(m["d"])
        if not any(f == m["f"] and t == frozenset(m["t"]) and abs((x - day).days) <= 3 for f, t, x in have):
            out.append(m)
    return sorted(out, key=lambda m: (m["to"], m["d"]), reverse=True)
