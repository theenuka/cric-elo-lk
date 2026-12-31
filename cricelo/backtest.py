"""Does the rating say more about the next innings than a plain career average?"""
import numpy as np
from scipy.stats import spearmanr
from collections import defaultdict


def backtest(rt, holdout=0.3):
    dates = sorted(m.date for m in rt.matches)
    cut = dates[int(len(dates) * (1 - holdout))]
    res = {}
    for kind in ("bat", "bowl"):
        tot = defaultdict(lambda: [0, 0, 0])   # runs, outs/wkts, balls
        pred, avg, rate, real = [], [], [], []
        for r in rt.perf:
            if r["kind"] != kind:
                continue
            t = tot[r["pid"]]
            if r["m"].date >= cut and r["n"] >= 5:
                if kind == "bat":
                    avg.append(t[0] / max(t[1], 1)); rate.append(t[0] / max(t[2], 1))
                else:
                    avg.append(-t[0] / max(t[1], .5)); rate.append(-t[0] / max(t[2], 1))
                pred.append(r["before"]); real.append(r["raw"])
            t[0] += r["runs"]; t[2] += r["balls"]
            t[1] += r["out"] if kind == "bat" else r["wkts"]
        rho = lambda a: float(spearmanr(a, real)[0]) if len(a) > 30 else None
        res[kind] = dict(innings=len(real), rating=rho(pred), average=rho(avg), rate=rho(rate))
    return res
