"""Whole-career totals, the seasons before the ball-by-ball data included.

Cricsheet's register gives each player's Cricinfo number, Wikidata turns that number into the player's
Wikipedia article, and the article's statistics box holds the totals. Players are matched by number,
never by name. The totals are shown on the player page and play no part in the rating.
"""
import csv
import html
import io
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


def articles(ids):
    """Cricsheet id -> Wikipedia article title."""
    text = get("https://cricsheet.org/register/people.csv")
    rows = csv.DictReader(io.StringIO(text))
    if "identifier" not in (rows.fieldnames or []):
        raise ValueError(f"Cricsheet's register looks different: {re.sub(r'(?s)<(script|style).*?</.1>|<[^>]+>', ' ', text).split()[:40]}")
    info = {r["key_cricinfo"]: r["identifier"] for r in rows if r["identifier"] in ids and r.get("key_cricinfo")}
    out, keys = {}, sorted(info)
    for i in range(0, len(keys), 300):
        q = "SELECT ?id ?a WHERE { VALUES ?id { %s } ?p wdt:P2697 ?id . ?a schema:about ?p ; schema:isPartOf <https://en.wikipedia.org/> . }" % " ".join(f'"{k}"' for k in keys[i:i + 300])
        got = json.loads(get("https://query.wikidata.org/sparql", urllib.parse.urlencode({"query": q, "format": "json"}).encode(), {"Accept": "application/sparql-results+json"}))
        for b in got["results"]["bindings"]:
            out[info[b["id"]["value"]]] = urllib.parse.unquote(b["a"]["value"].rsplit("/wiki/", 1)[1]).replace("_", " ")
    return out


def texts(titles):
    """title -> wikitext."""
    out = {}
    for i in range(0, len(titles), 40):
        q = urllib.parse.urlencode(dict(action="query", prop="revisions", rvprop="content", rvslots="main", titles="|".join(titles[i:i + 40]), format="json", formatversion=2, maxlag=5))
        got = json.loads(get("https://en.wikipedia.org/w/api.php", q.encode()))["query"]
        back = {n["to"]: n["from"] for n in got.get("normalized", [])}
        for p in got["pages"]:
            if "revisions" in p:
                out[back.get(p["title"], p["title"])] = p["revisions"][0]["slots"]["main"]["content"]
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


def probe(players):
    """What the sources hold, for a look in the Lab."""
    ids = {p["id"]: p["name"] for p in players}
    at = articles(set(ids))
    body = texts(sorted(set(at.values())))
    got = {i: read(body[t]) for i, t in at.items() if t in body}
    print(f"{len(ids)} players, {len(at)} with an article, {sum(bool(g) for g in got.values())} with statistics")
    for k in ("test", "odi", "t20i", "fc", "la", "t20"):
        print(k, sum(k in g for g in got.values()))
    want = ("Kusal Mendis", "Wanindu Hasaranga", "Angelo Mathews", "Dinesh Chandimal", "Dunith Wellalage", "Kamil Mishara", "Chamika Karunaratne", "Avishka Fernando")
    for i, g in got.items():
        if ids[i] in want:
            print(ids[i], "|", at[i], "|", json.dumps(g))
    f = [k for i, t in at.items() if t in body for k in [fields(body[t]).get(f"column{n}") for n in range(1, 7)] if k]
    print(sorted({x: f.count(x) for x in set(f)}.items(), key=lambda x: -x[1])[:30])
