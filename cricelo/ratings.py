"""Walk through matches in date order and keep every player's rating."""
from bisect import bisect_left
from collections import defaultdict
from datetime import date

import numpy as np

from .config import FIELD_MIN, FIELD_PRIOR, FIELD_SHARE, FORMATS, TOP_ANCHOR, WIN_BONUS, WIN_SHARE
from .context import Context


class Line:
    """One player, one format, one discipline."""
    __slots__ = ("num", "den", "tot", "inns", "last", "hist", "sk_num", "sk_den")

    def __init__(self):
        self.num = self.den = self.tot = self.sk_num = self.sk_den = 0.0
        self.inns, self.last, self.hist = 0, None, []


class Ratings:
    def __init__(self, matches, fmt, scale=None, local=None, ctx=None):
        self.local = local      # players the scale is set by; everyone when None
        self.fmt, self.cfg = fmt, FORMATS[fmt]
        self.matches = [m for m in matches if m.fmt == fmt]
        self.day = self.matches[-1].date
        self.ctx = ctx or Context(self.matches, fmt)
        self.lines = {"bat": defaultdict(Line), "bowl": defaultdict(Line), "field": defaultdict(Line)}
        self._keepers()
        self.perf = []          # one row per innings, for stats, stories and the backtest
        self._run()
        for k, tab in self.lines.items():
            self.lines[k] = {p: ln for p, ln in tab.items() if ln.inns}
        self.scale = scale or self._calibrate()
        self._points()

    def _keepers(self):
        """Anyone with a stumping keeps wicket. Keepers are measured against keepers."""
        self.keepers = {h for m in self.matches for b in m.balls if b.kind == "stumped" for h in b.hands}
        tot = {True: [0.0, 0], False: [0.0, 0]}
        for m in self.matches:
            for (pid, inn), x in self._field(m).items():
                t = tot[pid in self.keepers]
                t[0] += x["v"]
                t[1] += 1
        mean = {k: v / max(n, 1) for k, (v, n) in tot.items()}
        self.field_mean = mean[False] or 1.0
        self.keeper_scale = self.field_mean / mean[True] if mean[True] else 1.0

    def _field(self, m):
        """One row for every player in every innings his side was in the field."""
        out = {}
        for inn, batting in m.bat_team.items():
            for t, ps in m.squads.items():
                if t != batting:
                    for p in ps:
                        out[(p, inn)] = dict(v=0.0, raw=0.0, balls=0, runs=0, ct=0, st=0, ro=0)
        for i, inn in enumerate(m.card or []):
            for p, ct, st, ro in inn["field"]:
                x, price = out.get((p, i)), self.ctx.price[min(i, 3)]
                if x is not None:
                    x["ct"], x["st"], x["ro"] = ct, st, ro
                    x["v"] = price * (FIELD_SHARE["caught"] * ct + FIELD_SHARE["stumped"] * st + FIELD_SHARE["run out"] * ro)
        for b in m.balls:
            for h in b.hands:
                x = out.get((h, b.inn))
                if x is None or b.kind not in FIELD_SHARE:
                    continue
                x["v"] += FIELD_SHARE[b.kind] * self.ctx.cost(b) / len(b.hands)
                x["st" if b.kind == "stumped" else "ro" if b.kind == "run out" else "ct"] += 1
        return out

    def fade(self, last, day):
        """What is left of an innings after this long. Domestic players get few games a year, so
        counting innings alone would keep a good season from years ago alive for too long."""
        half = self.cfg.get("half_life")
        if not half or not last:
            return 1.0
        return 0.5 ** (max(0, (date.fromisoformat(day) - date.fromisoformat(last)).days) / half)

    def _form(self, kind, num, den, tot, n):
        """Recent innings count most, but the whole career always has a say, so a player who has
        been away keeps his standing and one bad month does not wipe out five good years."""
        if kind == "field":     # pulled towards an average fielder; half of average is zero
            return (num + FIELD_PRIOR * self.field_mean) / (den + FIELD_PRIOR) - self.field_mean / 2
        whole, k = tot / (n + self.cfg["prior"]), self.cfg["career"]
        recent = num / (den + self.cfg["settle"])
        w = den / (den + k) if den else 0.0
        return w * recent + (1 - w) * whole

    def form(self, ln, kind="bat", day=None):
        f = self.fade(ln.last, day) if day else 1.0
        return self._form(kind, ln.num * f, ln.den * f, ln.tot, ln.inns)

    def skill(self, ln):
        return ln.sk_num / (ln.sk_den + self.cfg["skill_balls"])

    def damp(self, n):
        first, full = self.cfg["damp"]
        return min(1.0, first + (1 - first) * (n - 1) / (full - 1)) if n else 0.0

    def _run(self):
        ctx, bat, bowl = self.ctx, self.lines["bat"], self.lines["bowl"]
        for m in self.matches:
            c, lvl = ctx.cond[m.id], ctx.level[m.event]
            team_of = {p: t for t, ps in m.squads.items() for p in ps}
            sb = {p: self.skill(bat[p]) for p in team_of}      # frozen before the match
            sw = {p: self.skill(bowl[p]) for p in team_of}
            B = defaultdict(lambda: dict(v=0.0, raw=0.0, swing=0.0, balls=0, runs=0, out=False, f4=0, f6=0))
            W = defaultdict(lambda: dict(v=0.0, raw=0.0, swing=0.0, balls=0, runs=0, wkts=0))
            for i, inn in enumerate(m.card or []):
                faced, sent = sum(x[2] for x in inn["bat"]) or 1, sum(x[1] for x in inn["bowl"]) or 1
                attack = sum(sw.get(p, 0) * b for p, b, _, _ in inn["bowl"]) / sent
                order = sum(sb.get(p, 0) * b for p, _, b, _, _, _ in inn["bat"]) / faced
                for p, r, b, x4, x6, out in inn["bat"]:
                    raw = ctx.card_bat(i, r, b, out) - c * b
                    if b or out:
                        B[(i, p)].update(raw=raw + ctx.rep_bat * b, v=raw + (attack + lvl + ctx.rep_bat) * b, balls=b, runs=r, out=out, f4=x4, f6=x6)
                for p, b, r, w in inn["bowl"]:
                    raw = ctx.card_bowl(i, r, b, w) + c * b
                    if b:
                        W[(i, p)].update(raw=raw + ctx.rep_bowl * b, v=raw + (order + lvl + ctx.rep_bowl) * b, balls=b, runs=r, wkts=w)
            effect, a = ctx.impact.get(m.id), self.cfg.get("impact", 0)
            for n, b in enumerate(m.balls):
                # A run-out at the other end is not the striker's or the bowler's doing.
                swing = effect[n] if effect is not None and a and (b.out is None or b.out == b.batter) else None
                if b.faced:
                    x = B[(b.inn, b.batter)]
                    raw = ctx.value_bat(b) - c
                    x["raw"] += raw + ctx.rep_bat
                    x["v"] += (raw if swing is None else (1 - a) * raw + a * swing) + sw.get(b.bowler, 0) + lvl + ctx.rep_bat
                    x["swing"] += swing or 0
                    x["balls"] += 1
                    x["runs"] += b.runs
                    x["f4"] += b.runs == 4
                    x["f6"] += b.runs == 6
                if b.out:
                    y = B[(b.inn, b.out)]
                    y["out"] = True
                    if b.out != b.batter:                       # run out at the other end
                        y["v"] -= ctx.cost(b) / 2
                        y["raw"] -= ctx.cost(b) / 2
                x = W[(b.inn, b.bowler)]
                raw = ctx.value_bowl(b) + c
                x["raw"] += raw + ctx.rep_bowl
                x["v"] += (raw if swing is None else (1 - a) * raw - a * swing) + sb.get(b.batter, 0) + lvl + ctx.rep_bowl
                x["swing"] -= swing or 0
                x["balls"] += b.legal
                x["runs"] += b.charged
                x["wkts"] += b.bowler_wkt
            mine, side = defaultdict(float), defaultdict(float)      # good work, by player and by team
            for D in (B, W):
                for (_, pid), x in D.items():
                    if x["v"] > 0:
                        mine[pid] += x["v"]
                        side[team_of.get(pid)] += x["v"]
            for kind, D, table in (("bat", B, bat), ("bowl", W, bowl)):
                for (inn, pid), x in D.items():
                    ln, team = table[pid], team_of.get(pid)
                    won = m.winner is not None and team == m.winner
                    v = x["v"]
                    if won and v > 0:       # the bigger your part in the win, the bigger the bonus
                        v *= 1 + WIN_BONUS * min(1.0, mine[pid] / side[team] / WIN_SHARE)
                    top = self.cfg["cap"][kind == "bowl"]
                    v = top * float(np.tanh(v / top))
                    f = self.fade(ln.last, m.date)
                    ln.num, ln.den = ln.num * f, ln.den * f
                    row = dict(kind=kind, pid=pid, m=m, inn=inn, team=team, won=won,
                               before=self.form(ln), n=ln.inns, **x)
                    d = self.cfg["decay"]
                    ln.num, ln.den = ln.num * d + v, ln.den * d + 1
                    ln.tot += v
                    ln.inns += 1
                    ln.last = m.date
                    k = 0.998 ** x["balls"]
                    rep = ctx.rep_bat if kind == "bat" else ctx.rep_bowl
                    ln.sk_num = ln.sk_num * k + x["v"] - rep * x["balls"]
                    ln.sk_den = ln.sk_den * k + x["balls"]
                    row["form"], row["inns"], row["state"] = self.form(ln), ln.inns, (ln.num, ln.den, ln.tot, ln.inns)
                    self.perf.append(row)
            tab = self.lines["field"]
            for (pid, inn), x in self._field(m).items():
                ln, d = tab[pid], self.cfg["decay"]
                top = 3 * self.field_mean        # three catches count for more than one, but not three times
                x["v"] = top * float(np.tanh(x["v"] * (self.keeper_scale if pid in self.keepers else 1) / top))
                f = self.fade(ln.last, m.date)
                ln.num, ln.den = ln.num * f, ln.den * f
                row = dict(kind="field", pid=pid, m=m, inn=inn, team=team_of.get(pid), won=False,
                           before=self.form(ln, "field"), n=ln.inns, **x)
                ln.num, ln.den, ln.tot = ln.num * d + x["v"], ln.den * d + 1, ln.tot + x["v"]
                ln.inns, ln.last = ln.inns + 1, m.date
                row["form"], row["inns"], row["state"] = self.form(ln, "field"), ln.inns, (ln.num, ln.den, ln.tot, ln.inns)
                self.perf.append(row)

    def need(self, kind):
        return FIELD_MIN if kind == "field" else self.cfg["min_innings"]

    def _calibrate(self):
        out = {}
        for kind, tab in self.lines.items():
            f = [self.form(ln, kind, self.day) for p, ln in tab.items() if ln.inns >= self.need(kind) and (self.local is None or p in self.local)]
            top = np.percentile(f, 99) if f else 10
            out[kind] = float(top / -np.log(1 - TOP_ANCHOR))
        return out

    def points(self, kind, form, n):
        s = self.scale[kind]
        x = s * 0.15 * np.log1p(np.exp(form / (s * 0.15)))      # soft floor at zero
        return 1000 * (1 - np.exp(-x / s)) * self.damp(n)

    def _points(self):
        for r in self.perf:
            r["pts"] = self.points(r["kind"], r["form"], r["inns"])
            self.lines[r["kind"]][r["pid"]].hist.append((r["m"].date, r["pts"], r))

    def now(self, kind, pid):
        ln = self.lines[kind][pid]
        return self.points(kind, self.form(ln, kind, self.day), ln.inns)

    def at(self, kind, pid, day):
        """Rating at the start of a given day."""
        h = self.lines[kind][pid].hist
        i = bisect_left([x[0] for x in h], day)
        if not i:
            return 0.0
        r = h[i - 1][2]
        f = self.fade(r["m"].date, day)
        num, den, tot, n = r["state"]
        return self.points(kind, self._form(kind, num * f, den * f, tot, n), n)

    def ranked(self, kind, pid, today):
        ln = self.lines[kind][pid]
        gap = (date.fromisoformat(today) - date.fromisoformat(ln.last)).days
        return ln.inns >= self.need(kind) and gap <= self.cfg["window_days"]
