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
from datetime import date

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
            out[re.sub(r"[\s_]+", " ", k.strip().lower())] = plain(v)      # "bat_avg1" and "bat avg1" are both in use
    return out


def plain(v):
    v = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", v)
    v = re.sub(r"\{\{\s*(?:nowrap|small|nobr)\s*\|([^{}]*)\}\}", r"\1", v, flags=re.I)
    v = re.sub(r"\{\{\s*(?:ndash|snd|en dash|dash)\s*\}\}", "–", v, flags=re.I)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", v))).strip()


def whole(v):
    v = v.replace(",", "").strip()
    return int(v) if v.isdigit() else None


def pair(v):
    """'11/24' -> [11, 24], '78/–' -> [78, 0], '–' -> [None, None]."""
    a, _, b = v.replace(",", "").partition("/")
    a, b = whole(a), whole(b)
    return [None, None] if a is None else [a, b or 0]


def read(text):
    """{'date': '20 November 2026', 'fc': [matches, runs, average, hundreds, fifties, best score, balls,
    wickets, average, five-fors, best figures, catches, stumpings]}. Anything unreadable is None."""
    f, out = fields(text), {}

    def like(key, pattern, turn=str):
        v = re.sub(r"[ ,]", "", f.get(key, ""))
        return turn(v) if re.fullmatch(pattern, v) else None

    for n in map(str, range(1, 7)):
        name = re.sub(r"[^a-z0-9 -]", "", f.get("column" + n, "").lower()).strip()
        key = next((k for k, pat in FORMAT if re.fullmatch(pat, name)), None)
        played, runs = whole(f.get("matches" + n, "")), whole(f.get("runs" + n, ""))
        if not key or not played or runs is None or key in out:
            continue
        five = whole(f.get("fivefor" + n, "") or f.get("five for" + n, ""))
        out[key] = [played, runs, like("bat avg" + n, r"\d+(\.\d+)?", float), *pair(f.get("100s/50s" + n, "") or f.get("100s 50s" + n, "")), like("top score" + n, r"\d+\*?"),
                    whole(f.get("deliveries" + n, "")), whole(f.get("wickets" + n, "")), like("bowl avg" + n, r"\d+(\.\d+)?", float), five, like("best bowling" + n, r"\d+/\d+"),
                    *pair(f.get("catches/stumpings" + n, "") or f.get("catches stumpings" + n, ""))]
    if out:
        day, year = f.get("date", ""), f.get("year", "")
        out["date"] = day if re.search(r"\d{4}", day) else f"{day} {year}".strip() if year.isdigit() else day
    return out


def same(rec, got):
    """Is the article about the player we have? Our own count of his internationals decides."""
    both = [k for k in ("test", "odi", "t20i") if k in rec and k in got]
    if not both:
        return False
    near = all(.5 * rec[k][0] - 3 <= got[k][0] <= 1.5 * rec[k][0] + 6 for k in both)
    best = any(rec[k][1][0] and rec[k][1][3].rstrip("*") == (got[k][5] or "").rstrip("*") for k in both) or any(rec[k][2][3] and rec[k][2][4] == got[k][10] for k in both)
    return near and best


def find(players, who=None):
    """Player id -> totals, for everyone who has played for Sri Lanka. people.json can name the article."""
    caps = [p for p in players if any(k in (p.get("rec") or {}) for k in ("test", "odi", "t20i"))]
    names = {p["id"]: [t for n in dict.fromkeys([(who or {}).get(p["id"], {}).get("article"), p["name"], p.get("alt")]) if n for t in (n, f"{n} (cricketer)")] for p in caps}
    body, out = texts(sorted({t for ts in names.values() for t in ts})), {}
    for p in caps:
        for t in names[p["id"]]:
            if t in body:
                got = read(body[t][1])
                if same(p["rec"], got):
                    out[p["id"]] = {"page": body[t][0], **got}
                    break
    return out


def update(file, players, who, today, days=6):
    """Look again once a week. The last copy stays when the source cannot be reached or looks wrong."""
    old = json.loads(file.read_text()) if file.exists() else {}
    if old and (today - date.fromisoformat(old["day"])).days < days:
        return False
    try:
        got = find(players, who)
    except (OSError, ValueError, KeyError) as err:
        print(f"career totals: could not be read ({err}), using the last copy")
        return False
    if len(got) < .8 * len(old.get("players", {})):
        print(f"career totals: only {len(got)} found, using the last copy")
        return False
    file.write_text(json.dumps({"day": today.isoformat(), "players": got}, ensure_ascii=False, separators=(",", ":")).replace('},"', '},\n"') + "\n")
    lost = [p["name"] for p in players if p["id"] not in got and any(k in (p.get("rec") or {}) for k in ("test", "odi", "t20i"))]
    print(f"career totals: {len(got)} players, first-class for {sum('fc' in g for g in got.values())}, List A for {sum('la' in g for g in got.values())}, T20 for {sum('t20' in g for g in got.values())}")
    print("career totals: no article for", ", ".join(lost) or "nobody")
    return got != old.get("players")
