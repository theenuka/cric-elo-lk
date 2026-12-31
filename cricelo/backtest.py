"""Does the rating say more about what comes next than a plain career average?"""
import itertools
from collections import defaultdict

import numpy as np
from scipy.stats import spearmanr

from . import config
from .ratings import Ratings


def rows(rt, kind, holdout=0.4, ahead=5):
    """For every innings in the last part of the data: what we knew before it, and what came next."""
    dates = sorted(m.date for m in rt.matches)
    cut = dates[int(len(dates) * (1 - holdout))]
    by = defaultdict(list)
    for r in rt.perf:
        if r["kind"] == kind:
            by[r["pid"]].append(r)
    out = []
    for rs in by.values():
        runs = outs = balls = 0
        for i, r in enumerate(rs):
            if r["m"].date >= cut and r["n"] >= 5:
                if kind == "bat":
                    avg, rate = runs / max(outs, 1), runs / max(balls, 1)
                else:
                    avg, rate = -runs / max(outs, .5), -runs / max(balls, 1)
                nxt = rs[i:i + ahead]
                out.append((r["before"], rt.points(kind, r["before"], r["n"]), avg, rate, r["raw"],
                            np.mean([x["raw"] for x in nxt]), np.mean([x["swing"] for x in nxt])))
            runs, balls, outs = runs + r["runs"], balls + r["balls"], outs + (r["out"] if kind == "bat" else r["wkts"])
    return np.array(out)


def rho(a, b):
    return float(spearmanr(a, b)[0]) if len(a) > 30 and np.ptp(b) else float("nan")


def backtest(rt, holdout=0.4):
    res = {}
    for kind in ("bat", "bowl"):
        x = rows(rt, kind, holdout)
        res[kind] = dict(innings=len(x), **{n: rho(x[:, i], x[:, 5]) if len(x) else float("nan") for i, n in enumerate(("form", "rating", "average", "rate"))})
    return res


def tune(matches, local):
    """Try settings and show how well each one sees the next five innings coming."""
    ctx = {f: Ratings(matches, f, local=local).ctx for f in config.FORMATS if any(m.fmt == f for m in matches)}
    keep = {f: dict(c) for f, c in config.FORMATS.items()}
    print("Next five innings, rank correlation: runs value / effect on winning. One standard error is about 0.03 to 0.04.")
    print(f"{'setting':34}" + "".join(f"{f + ' ' + k:>16}" for f in ctx for k in ("bat", "bowl")) + "      mean")

    def show(name, bonus=None, **change):
        was = config.WIN_BONUS
        import cricelo.ratings as R
        if bonus is not None:
            R.WIN_BONUS = bonus
        cells, vals, ns = [], [], []
        for f in ctx:
            config.FORMATS[f].update(keep[f], **change)
            rt = Ratings(matches, f, local=local, ctx=ctx[f])
            for kind in ("bat", "bowl"):
                x = rows(rt, kind)
                a, b = rho(x[:, 0], x[:, 5]), rho(x[:, 0], x[:, 6])
                cells.append(f"{a:+.3f}/{b:+.3f}" if b == b else f"{a:+.3f}/  -   ")
                vals.append(a if b != b else (a + b) / 2)
                ns.append(len(x))
            config.FORMATS[f].update(keep[f])
        R.WIN_BONUS = was
        print(f"{name:34}" + "".join(f"{c:>16}" for c in cells) + f"    {np.average(vals, weights=ns):+.4f}")

    base = dict(half_life=365, impact=.35, decay=.97, career=6, prior=12)
    show("recent innings only", bonus=0, half_life=None, impact=0, decay=.97, career=0, prior=12)
    for half, k in itertools.product((180, 270, 365, 545, 730), (3, 6, 12)):
        show(f"half-life {half} career {k}", **{**base, "half_life": half, "career": k})
    for d in (.93, .95, .99):
        show(f"decay {d}", **{**base, "decay": d})
    for a in (0, .2, .5, .75):
        show(f"impact {a}", **{**base, "impact": a})
    for w in (0, .1, .5):
        show(f"win bonus {w}", bonus=w, **base)
    for p in (6, 20):
        show(f"prior {p}", **{**base, "prior": p})


def leaders(matches, local, names, fmt="t20", n=15):
    """The top of the table under different memories, to see whether it looks right."""
    keep, ctx = dict(config.FORMATS[fmt]), None
    for kind in ("bat", "bowl"):
        for half, k in ((180, 6), (365, 6), (365, 12), (730, 6)):
            config.FORMATS[fmt].update(keep, half_life=half, career=k)
            rt = Ratings(matches, fmt, local=local, ctx=ctx)
            ctx = rt.ctx
            top = sorted((p for p in rt.lines[kind] if p in local and rt.ranked(kind, p, rt.day)), key=lambda p: -rt.now(kind, p))
            print(f"{fmt} {kind} half-life {half} career {k}: " + ", ".join(f"{i + 1} {names[p]} {rt.now(kind, p):.0f}" for i, p in enumerate(top[:n])))
    config.FORMATS[fmt].update(keep)
