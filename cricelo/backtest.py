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

    base = dict(half_life=365, decay=.97, career=6, prior=12, settle=4)
    for half, k, q in itertools.product((365, 545), (6, 10, 15), (4, 8, 12)):
        show(f"half-life {half} career {k} settle {q}", **{**base, "half_life": half, "career": k, "settle": q})


def leaders(matches, local, names, fmt="t20", n=15):
    """The top of the table under different memories, to see whether it looks right."""
    keep, ctx = dict(config.FORMATS[fmt]), None
    for kind in ("bat", "bowl"):
        for half, k, q in ((365, 6, 4), (365, 10, 8), (365, 10, 12), (365, 15, 12), (545, 10, 8)):
            config.FORMATS[fmt].update(keep, half_life=half, career=k, settle=q)
            rt = Ratings(matches, fmt, local=local, ctx=ctx)
            ctx = rt.ctx
            step = [abs(b[1] - a[1]) for ln in rt.lines[kind].values() for a, b in zip(ln.hist[19:], ln.hist[20:])]
            top = sorted((p for p in rt.lines[kind] if p in local and rt.ranked(kind, p, rt.day)), key=lambda p: -rt.now(kind, p))
            print(f"{fmt} {kind} half-life {half} career {k} settle {q}: one innings moves a rating by {np.median(step):.0f}, one in twenty by {np.percentile(step, 95):.0f} | "
                  + ", ".join(f"{i + 1} {names[p]} {rt.now(kind, p):.0f}" for i, p in enumerate(top[:n])))
    config.FORMATS[fmt].update(keep)


def cardcheck(matches, names, people, share=0.4):
    """Replace the latest first-class matches with their own scorecards and see how far ratings move."""
    from . import cards, export
    fc = [m for m in matches if m.fmt == "fc" and m.balls]
    local, cut = export.locals_(matches, people), int(len(fc) * (1 - share))
    full = Ratings(fc, "fc", local=local)
    mixed = Ratings(fc[:cut] + [cards.to_match(cards.from_balls(m, names), lambda n, t: n) for m in fc[cut:]], "fc", scale=full.scale, local=local)
    print(f"{len(fc) - cut} of {len(fc)} matches rated from the scorecard alone")
    for kind in ("bat", "bowl", "field"):
        ids = [p for p in full.lines[kind] if p in local and full.ranked(kind, p, full.day)]
        a, b = np.array([full.now(kind, p) for p in ids]), np.array([mixed.now(kind, p) for p in ids])
        gap, top = np.abs(a - b), lambda v: {ids[i] for i in np.argsort(-v)[:20]}
        print(f"{kind:5} {len(ids)} players: rank correlation {rho(a, b):.3f}, typical difference {np.median(gap):.0f} points, one in twenty more than {np.percentile(gap, 95):.0f}, {len(top(a) & top(b))} of the top 20 the same")
