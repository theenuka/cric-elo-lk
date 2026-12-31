"""Whole-career totals for internationals, the seasons before the ball-by-ball data included.

They come from the statistics box of the player's Wikipedia article. A name alone is never enough: the
article is used only when its international figures are those of the player we have. The totals are
shown on the player page and play no part in the rating.
"""
import html
import json
import re
import time
import urllib.parse
import urllib.request

AGENT = {"User-Agent": "cric-elo-lk (https://github.com/theenuka/cric-elo-lk)"}
FORMAT = [("t20i", r"t(wenty)?20\s*i(nternational)?s?"), ("odi", r"odis?|one[- ]day internationals?"), ("test", r"tests?( cricket)?"),
          ("fc", r"fc|first[- ]class( cricket)?"), ("la", r"la|list[- ]a( cricket)?"), ("t20", r"t20s?|twenty20( cricket)?")]


def get(url, data=None, head=None):
    for wait in (3, 15, None):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data, AGENT | (head or {})), timeout=60) as r:
                return r.read().decode("utf-8-sig")
        except OSError:
            if wait is None:
                raise
            time.sleep(wait)


def texts(titles):
    """title -> wikitext."""
    out = {}
    for i in range(0, len(titles), 40):
        q = urllib.parse.urlencode(dict(action="query", prop="revisions", rvprop="content", rvslots="main", redirects=1, titles="|".join(titles[i:i + 40]), format="json", formatversion=2, maxlag=5))
        got = json.loads(get("https://en.wikipedia.org/w/api.php", q.encode()))["query"]
        body = {p["title"]: p["revisions"][0]["slots"]["main"]["content"] for p in got["pages"] if "revisions" in p}
        step = {n["from"]: n["to"] for k in ("normalized", "redirects") for n in got.get(k, [])}
        for t in titles[i:i + 40]:
            at = t
            while at in step and at != step[at]:
                at = step[at]
            if at in body:
                out[t] = (at, body[at])
    return out


def fields(text):
    """The parameters of the article's statistics box."""
    m = re.search(r"\{\{\s*Infobox cricketer", text, re.I)
    if not m:
        return {}
    text = re.sub(r"<!--.*?-->|<ref[^>/]*/>|<ref.*?</ref>", "", text[m.start():], flags=re.S)
    depth, i, parts, last = 0, 0, [], 2
    while i < len(text) - 1:
        two = text[i:i + 2]
        if two in ("{{", "[["):
            depth, i = depth + 1, i + 2
            continue
        if two in ("}}", "]]"):
            depth, i = depth - 1, i + 2
            if depth == 0:
                parts.append(text[last:i - 2])
                break
            continue
        if text[i] == "|" and depth == 1:
            parts.append(text[last:i])
            last = i + 1
        i += 1
    out = {}
    for p in parts[1:]:
        k, eq, v = p.partition("=")
        if eq:
            out[re.sub(r"\s+", " ", k.strip().lower())] = plain(v)
    return out


def plain(v):
    v = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", v)
    v = re.sub(r"\{\{\s*(?:nowrap|small|nobr)\s*\|([^{}]*)\}\}", r"\1", v, flags=re.I)
    v = re.sub(r"\{\{\s*(?:ndash|snd|en dash|dash)\s*\}\}", "–", v, flags=re.I)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", v))).strip()


def whole(v):
    v = v.replace(",", "").strip()
    return int(v) if v.isdigit() else None


def pair(v, sep="/"):
    a, _, b = v.replace(",", "").partition(sep)
    return [whole(a), whole(b)]


def read(text):
    """{'date': '28 September 2025', 'fc': [matches, runs, average, hundreds, fifties, best score, balls, wickets, average, five-fors, best, catches, stumpings]}"""
    f, out = fields(text), {}
    for n in range(1, 7):
        name = re.sub(r"[^a-z0-9 -]", "", f.get(f"column{n}", "").lower()).strip()
        key = next((k for k, pat in FORMAT if re.fullmatch(pat, name)), None)
        m, runs = whole(f.get(f"matches{n}", "")), whole(f.get(f"runs{n}", ""))
        if not key or not m or key in out:
            continue
        num = lambda k: (lambda v: float(v) if re.fullmatch(r"\d+(\.\d+)?", v) else None)(f.get(f"{k}{n}", "").replace(",", ""))
        text_ = lambda k, pat: (lambda v: v if re.fullmatch(pat, v) else None)(f.get(f"{k}{n}", "").replace(" ", "").replace("–", "/") if k == "best bowling" else f.get(f"{k}{n}", "").replace(" ", ""))
        out[key] = [m, runs, num("bat avg"), *pair(f.get(f"100s/50s{n}", "")), text_("top score", r"\d+\*?"), whole(f.get(f"deliveries{n}", "")), whole(f.get(f"wickets{n}", "")), num("bowl avg"),
                    whole(f.get(f"fivefor{n}", "")), text_("best bowling", r"\d+/\d+"), *pair(f.get(f"catches/stumpings{n}", ""))]
    if out:
        out["date"] = f.get("date", "")
    return out


def same(rec, got):
    """Is the article about the player we have? Our own count of his internationals decides."""
    both = [k for k in ("test", "odi", "t20i") if k in rec and k in got]
    if not both:
        return False
    near = all(.5 * rec[k][0] - 3 <= got[k][0] <= 1.5 * rec[k][0] + 6 for k in both)
    top = any(rec[k][1][0] and rec[k][1][3].rstrip("*") == (got[k][5] or "").rstrip("*") for k in both)
    return near and top


def find(players):
    """Player id -> totals, for everyone who has played for Sri Lanka."""
    caps = [p for p in players if any(k in (p.get("rec") or {}) for k in ("test", "odi", "t20i"))]
    names = {p["id"]: [t for n in dict.fromkeys([p["name"], p.get("alt")]) if n for t in (n, f"{n} (cricketer)")] for p in caps}
    body, out = texts(sorted({t for ts in names.values() for t in ts})), {}
    for p in caps:
        for t in names[p["id"]]:
            if t in body:
                got = read(body[t][1])
                if same(p["rec"], got):
                    out[p["id"]] = {"page": body[t][0], **got}
                    break
    return out


def probe(players):
    """What the source holds, for a look in the Lab."""
    b = texts(["Kusal Mendis", "Angelo Mathews", "Avishka Fernando (cricketer)", "Dunith Wellalage"])
    for t, (at, x) in b.items():
        m = x.lower().find("infobox")
        print("0 players,", t, at, len(x), repr(x[max(0, m - 5):m + 40]), {k: v for k, v in fields(x).items() if any(c.isdigit() for c in k) or k == "date"}, read(x))
    got, ids = find(players), {p["id"]: p for p in players}
    caps = [p for p in players if any(k in (p.get("rec") or {}) for k in ("test", "odi", "t20i"))]
    print(f"{len(caps)} players, {len(got)} found:", {k: sum(k in g for g in got.values()) for k in ("test", "odi", "t20i", "fc", "la", "t20")})
    print("0 players, not found:", ", ".join(p["name"] for p in caps if p["id"] not in got))
    for i, g in got.items():
        r = ids[i]["rec"]
        print("0 players,", ids[i]["name"], g["date"], {k: (r[k][0], g[k][0], r[k][1][2], g[k][1]) for k in ("test", "odi", "t20i") if k in r and k in g}, {k: g[k] for k in ("fc", "la", "t20") if k in g})
