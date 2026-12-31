"""What an ordinary ball is worth: the yardstick every innings is measured against."""
from collections import defaultdict

import numpy as np
from scipy.optimize import least_squares
from scipy.stats import norm

from . import config
from .config import FORMATS


class Context:
    def __init__(self, matches, fmt):
        self.fmt, self.cfg = fmt, FORMATS[fmt]
        self.matches = matches
        self._wicket_cost()
        self._baseline()
        self._grounds()
        self._levels()
        self._replacement()
        self._impact()

    def phase(self, b):
        if self.fmt == "fc":
            return min(b.inn, 3)
        return sum(b.over >= p for p in self.cfg["phases"])

    # --- price of a wicket -------------------------------------------------
    def _wicket_cost(self):
        if self.fmt == "fc":
            runs, outs = defaultdict(float), defaultdict(float)
            for m in self.matches:
                for b in m.balls:
                    runs[self.phase(b)] += b.runs
                    outs[self.phase(b)] += b.out is not None
            tot = sum(runs.values()) / max(sum(outs.values()), 1)
            self.price = {p: (runs[p] + tot * 100) / (outs[p] + 100) for p in range(4)}
            return
        # Runs still to come, by overs left and wickets down (Duckworth-Lewis shaped curve,
        # fitted on Sri Lankan first innings only).
        cells = defaultdict(list)
        N = self.cfg["overs"]
        for m in self.matches:
            first = [b for b in m.balls if b.inn == 0]
            left = sum(b.total for b in first)
            for b in first:
                cells[(N - b.over, b.wkts)].append(left)
                left -= b.total
        keys = [k for k, v in cells.items() if len(v) >= 5]
        u = np.array([k[0] for k in keys], float)
        w = np.array([k[1] for k in keys])
        y = np.array([np.mean(cells[k]) for k in keys])
        n = np.sqrt([len(cells[k]) for k in keys])

        def curve(th, u, w):
            F = np.concatenate([[1], np.cumprod(1 / (1 + np.exp(-th[2:11])))])[w]
            return np.exp(th[0]) * F * (1 - np.exp(-np.exp(th[1]) * u / F))

        start = np.r_[np.log(y.max() * 1.6), np.log(1.2 / N), np.full(9, 1.8)]
        fit = least_squares(lambda th: np.r_[n * (curve(th, u, w) - y), 3 * (th[2:11] - 1.8)], start)
        self.curve = lambda a, b: curve(fit.x, np.asarray(a, float), np.asarray(b))
        g = np.arange(0, N + 1)
        self.togo = np.array([self.curve(g, np.full(len(g), k)) for k in range(10)] + [np.zeros(len(g))])

    def cost(self, b):
        if self.fmt == "fc":
            return self.price[self.phase(b)]
        left = max(self.cfg["overs"] - b.over, 1)
        return config.WICKET_SHARE * float(self.togo[b.wkts][left] - self.togo[b.wkts + 1][left])

    # --- the ordinary ball, by phase --------------------------------------
    def _baseline(self):
        """Average runs and average chance of a wicket on a ball in each phase."""
        t = defaultdict(lambda: np.zeros(6))
        for m in self.matches:
            for b in m.balls:
                x = t[self.phase(b)]
                if b.faced:
                    x[:3] += (b.runs, b.out == b.batter, 1)
                x[3:] += (b.charged, b.bowler_wkt, 1)
        self.exp_bat = {p: (x[0] / x[2], x[1] / x[2]) for p, x in t.items()}
        self.exp_bowl = {p: (x[3] / x[5], x[4] / x[5]) for p, x in t.items()}

    def value_bat(self, b):
        """Runs better than an ordinary ball, with this wicket priced at this moment."""
        r, w = self.exp_bat[self.phase(b)]
        return b.runs - r - self.cost(b) * ((b.out == b.batter) - w)

    def value_bowl(self, b):
        r, w = self.exp_bowl[self.phase(b)]
        return r - b.charged + self.cost(b) * (b.bowler_wkt - w)

    # --- the same, added up over a scorecard line (first-class only) -------
    def card_bat(self, inn, runs, balls, out):
        ph = min(inn, 3)
        r, w = self.exp_bat[ph]
        return runs - balls * r - self.price[ph] * (out - balls * w)

    def card_bowl(self, inn, runs, balls, wkts):
        ph = min(inn, 3)
        r, w = self.exp_bowl[ph]
        return balls * r - runs + self.price[ph] * (wkts - balls * w)

    # --- pitch and match conditions ---------------------------------------
    def _grounds(self):
        g, mt = defaultdict(lambda: [0.0, 0]), {}
        for m in self.matches:
            r = [self.value_bat(b) for b in m.balls if b.faced]
            mt[m.id] = (sum(r), len(r))
            if m.card:
                n = sum(x[2] for i in m.card for x in i["bat"])
                mt[m.id] = (sum(self.card_bat(k, r, b, out) for k, i in enumerate(m.card) for _, r, b, _, _, out in i["bat"]), n)
            g[m.venue][0] += mt[m.id][0]
            g[m.venue][1] += mt[m.id][1]
        k = 1200
        self.ground = {v: s / (n + k) for v, (s, n) in g.items()}
        km = 1500 if self.fmt == "fc" else 400
        self.cond = {}
        for m in self.matches:
            s, n = mt[m.id]
            gv = self.ground[m.venue]
            self.cond[m.id] = gv + (s / max(n, 1) - gv) * n / (n + km)

    # --- LPL against club cricket, from players who play both --------------
    def _levels(self):
        self.level = {e: 0.0 for e in {m.event for m in self.matches}}
        by = defaultdict(lambda: defaultdict(lambda: [0.0, 0]))
        for m in self.matches:
            for b in m.balls:
                if b.faced:
                    c = by[b.batter][m.event]
                    c[0] += self.value_bat(b) - self.cond[m.id]
                    c[1] += 1
        ref = config.LPL
        for e in self.level:
            if e == ref or ref not in self.level:
                continue
            num = den = 0.0
            for c in by.values():
                a, z = c[ref], c[e]
                if a[1] >= 40 and z[1] >= 40:
                    w = min(a[1], z[1])
                    num += w * (z[0] / z[1] - a[0] / a[1])
                    den += w
            self.level[e] = -num / (den + 1500)   # club balls are worth a little less

    # --- what the ball did to the chance of winning ------------------------
    def _impact(self):
        """Win probability before and after every ball, in runs: 1.0 is what one extra run is worth
        at the start of an even match. The same six is worth more in a tight finish and next to
        nothing once the game is gone. Rain-rule matches are left out because the target moved."""
        self.impact = {}
        if self.fmt == "fc":
            return
        N = self.cfg["overs"] * 6
        full = [m for m in self.matches if not m.rain and not m.result.startswith("No result")]
        tot = defaultdict(list)
        for m in full:
            if len(m.scores) == 2:
                tot[m.event].append(m.scores[0][1])
        if not tot:
            return
        every = np.concatenate([np.array(v, float) for v in tot.values()])
        par = {e: (np.sum(v) + 15 * every.mean()) / (len(v) + 15) for e, v in tot.items()}
        s = float(np.sqrt(np.mean([np.var(v) for v in tot.values() if len(v) > 5] or [np.var(every)])) / np.sqrt(N))
        self.swing = s * np.sqrt(N) / norm.pdf(0)       # runs in one whole win
        start = float(self.curve(self.cfg["overs"], 0))
        for m in full:
            if len(m.scores) != 2 or m.event not in par:
                continue
            target, out = m.scores[0][1] + 1, np.zeros(len(m.balls))
            for inn in sorted({b.inn for b in m.balls}):
                idx = [k for k, b in enumerate(m.balls) if b.inn == inn]
                bs = [m.balls[k] for k in idx]
                runs = np.r_[0, np.cumsum([b.total for b in bs])]
                left = N - np.r_[0, np.cumsum([b.legal for b in bs])]
                left = np.maximum(left, 0)
                down = np.minimum(np.r_[0, np.cumsum([b.out is not None for b in bs])], 10)
                more = np.where(down < 10, self.curve(left / 6, np.minimum(down, 9)), 0) * par[m.event] / start
                if inn == 0:
                    p = norm.cdf((runs + more - par[m.event]) / (s * np.sqrt(N + np.where(down < 10, left, 0))))
                else:
                    live = (left > 0) & (down < 10)
                    p = norm.cdf((more - (target - runs) + .5) / (s * np.sqrt(np.maximum(left, 1))))
                    p = np.where(runs >= target, 1.0, np.where(live, p, np.where(runs == target - 1, .5, 0.0)))
                out[idx] = np.diff(p) * self.swing
            self.impact[m.id] = out

    # --- zero on our scale: a tail-ender with the bat, a sixth bowler ------
    def _replacement(self):
        tail, part, allv = [], [], []
        for m in self.matches:
            seen = defaultdict(list)
            for b in m.balls:
                c = self.cond[m.id]
                if b.faced:
                    v = self.value_bat(b) - c
                    if m.order[(b.inn, b.batter)] >= 9:
                        tail.append(v)
                if b.bowler not in seen[b.inn]:
                    seen[b.inn].append(b.bowler)
                w = self.value_bowl(b) + c
                allv.append(w)
                if seen[b.inn].index(b.bowler) >= 5:
                    part.append(w)
        lo = 0.06 if self.fmt == "fc" else 0.15
        self.rep_bat = max(-float(np.mean(tail)) if tail else 0, lo * 2)
        self.rep_bowl = max(-float(np.mean(part)) if part else 0, lo)
