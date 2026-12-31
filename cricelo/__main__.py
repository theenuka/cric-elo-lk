"""python -m cricelo fetch | import | sample | build | cards | careers | audit | backtest | cardcheck | tune | freeze"""
import argparse
import json
import os
import shutil
import sys
import time
import urllib.error
import urllib.request
import zipfile
from datetime import date
from io import BytesIO
from pathlib import Path

from . import audit, backtest, cards, careers, checks, cricketdata, config, export, parse, records, results, sample
from .ratings import Ratings

ROOT = Path(__file__).resolve().parent.parent
RAW, SITE, CARDS, CAREERS = ROOT / "data/raw", ROOT / "data/site", ROOT / "data/cards", ROOT / "data/careers.json"
SOURCE = os.environ.get("CRICSHEET_URL", "https://cricsheet.org/downloads")


def unpack(key, data):
    """Put one Cricsheet zip under data/raw/<key>/ and count the new matches."""
    zf, folder = zipfile.ZipFile(BytesIO(data)), RAW / key
    files = {Path(n).name: zf.read(n) for n in zf.namelist() if n.endswith(".json")}
    if not files:
        raise ValueError(f"{key}: the zip has no matches in it")
    had = {p.name: p.read_bytes() for p in folder.glob("*.json")}
    shutil.rmtree(folder, ignore_errors=True)       # so a match Cricsheet withdraws goes too
    folder.mkdir(parents=True)
    for name, body in files.items():
        (folder / name).write_bytes(body)
    new, fixed = len(files.keys() - had.keys()), sum(had.get(n, b) != b for n, b in files.items())
    print(f"{key}: {len(files)} matches, {new} new, {fixed} corrected")
    return new + fixed + len(had.keys() - files.keys())


def fetch(keep=False):
    """Ask Cricsheet for each tournament, but only download the ones that changed.
    With keep, do not ask at all when there is already a copy of everything."""
    if keep and all(any((RAW / k).glob("*.json")) for k in [*config.TOURNAMENTS, records.INTL]):
        print("using the last copy")
        return 0
    memo = RAW / ".etags"
    tags, changed = json.loads(memo.read_text()) if memo.exists() else {}, 0
    for key in [*config.TOURNAMENTS, records.INTL]:
        head = {"User-Agent": "cric-elo-lk (github.com/theenuka)"}
        if key in tags and any((RAW / key).glob("*.json")):
            head |= {h: v for h, v in zip(("If-None-Match", "If-Modified-Since"), tags[key]) if v}
        for wait in (5, 30, None):
            try:
                with urllib.request.urlopen(urllib.request.Request(f"{SOURCE}/{'sri_lanka_male' if key == records.INTL else key}_json.zip", headers=head), timeout=60) as r:
                    changed += unpack(key, r.read())
                    tags[key] = [r.headers.get("ETag"), r.headers.get("Last-Modified")]
                break
            except urllib.error.HTTPError as err:
                if err.code == 304:
                    print(f"{key}: no change")
                    break
                if wait is None or err.code < 500:
                    raise
            except (urllib.error.URLError, TimeoutError, zipfile.BadZipFile) as err:
                if wait is None:
                    if any((RAW / key).glob("*.json")):      # busy or blocked: keep what we have, ask again next time
                        print(f"{key}: could not be downloaded ({err}), using the last copy")
                        break
                    raise
            time.sleep(wait)
        memo.write_text(json.dumps(tags))
    return changed


def real_only():
    if (RAW / "SAMPLE").exists():
        shutil.rmtree(RAW)


def tell(name, yes):
    """Pass a yes or no to the next step of the GitHub job."""
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write(f"{name}={'true' if yes else 'false'}\n")


def people():
    """Names, club moves and who is Sri Lankan, by Cricsheet id."""
    return json.loads((ROOT / "people.json").read_text())


def rate(matches, frozen=True):
    f = ROOT / "data/scale.json"
    scale = json.loads(f.read_text()) if frozen and f.exists() else {}
    show = export.locals_(matches, people())
    out = {k: Ratings(matches, k, scale.get(k), show) for k in config.FORMATS if any(m.fmt == k for m in matches)}
    return out


def load():
    matches, names = parse.load(RAW)
    if not matches:
        sys.exit(f"No matches in {RAW}. Run `fetch`, or put the Cricsheet JSON files there.")
    if not (RAW / "SAMPLE").exists():
        matches = sorted(matches + cards.load(CARDS, matches, names, people()), key=lambda m: (m.date, m.id))
    return matches, names


def main():
    ap = argparse.ArgumentParser(prog="cricelo")
    ap.add_argument("cmd", choices=["build", "sample", "fetch", "import", "cards", "careers", "audit", "backtest", "cardcheck", "tune", "freeze"])
    ap.add_argument("files", nargs="*", help="zips to import")
    ap.add_argument("--force", action="store_true", help="publish even if the checks complain")
    ap.add_argument("--keep", action="store_true", help="fetch: use the copy we have, if there is one")
    a = ap.parse_args()

    if a.cmd == "sample":
        shutil.rmtree(RAW, ignore_errors=True)
        _, n = sample.write(RAW)
        (RAW / "SAMPLE").write_text("made-up data\n")
        print(f"{n} made-up matches written")
    elif a.cmd == "fetch":
        real_only()
        RAW.mkdir(parents=True, exist_ok=True)
        tell("new", fetch(a.keep))
    elif a.cmd == "import":
        real_only()
        for f in a.files:
            key = Path(f).name.split("_")[0]
            if key not in config.TOURNAMENTS:
                sys.exit(f"{f}: expected one of " + ", ".join(k + "_json.zip" for k in config.TOURNAMENTS))
            unpack(key, Path(f).read_bytes())
    elif a.cmd == "build":
        matches, names = load()
        bad = checks.scorecards(matches)
        ratings, real, scale = rate(matches), not (RAW / "SAMPLE").exists(), ROOT / "data/scale.json"
        if real and not scale.exists():      # first real build: fix the scale so 700 means 700 next year
            scale.write_text(json.dumps({k: r.scale for k, r in ratings.items()}, indent=1))
        clubs = json.loads((ROOT / "clubs.json").read_text())
        ph = ROOT / "photos/photos.json"
        photos = json.loads(ph.read_text()) if ph.exists() else {}
        tmp = ROOT / "data/next"
        who = people() if real else {}
        newer = results.waiting(results.load(ROOT / "results.json", {t for m in matches for t in m.teams}), matches) if real else []
        abroad = records.internationals(RAW, export.locals_(matches, who)) if real else []
        P, meta, _ = export.build(ratings, names, clubs, photos, not real, tmp, who, newer, abroad, json.loads(CAREERS.read_text())["players"] if real and CAREERS.exists() else {})
        if real:
            print(f"{len(abroad)} internationals for the career records, up to {max((m.date for m in abroad), default='-')}")
        if set(who) - set(names):
            print("people.json has ids that are not in the data:", ", ".join(sorted(set(who) - set(names))))
        if newer:
            print(f"{len(newer)} newer results shown without ratings, {newer[-1]['d']} to {newer[0]['to']}")
        old = SITE / "site.json"
        was = json.loads(old.read_text())["meta"] if old.exists() else {}
        same_kind = was.get("sample") == meta["sample"]
        bad += checks.compare(SITE, tmp) if same_kind else []
        if bad and not a.force:
            print("HELD, nothing published:\n- " + "\n- ".join(bad))
            sys.exit(2)
        shutil.rmtree(SITE, ignore_errors=True)
        tmp.rename(SITE)
        tell("changed", was.get("sig") != meta["sig"])
        print(f"{len(P)} players, {sum(meta['matches'].values())} matches, up to {meta['last']}")
    elif a.cmd == "freeze":
        matches, _ = load()
        out = {k: r.scale for k, r in rate(matches, frozen=False).items()}
        (ROOT / "data/scale.json").write_text(json.dumps(out, indent=1))
        print("Scale frozen, so 700 means the same thing next year:", out)
    elif a.cmd == "cards":
        matches, names = parse.load(RAW)
        tell("new", cricketdata.update(CARDS, matches, json.loads((ROOT / "clubs.json").read_text())))
    elif a.cmd == "careers":
        now = SITE / "players.json"
        tell("new", now.exists() and careers.update(CAREERS, json.loads(now.read_text()), people(), date.today(), 0 if a.force else 6))
    elif a.cmd == "cardcheck":
        backtest.cardcheck(*load(), people())
    elif a.cmd == "audit":
        report, off, _ = audit.run(RAW, SITE, [m for m in load()[0] if m.card])
        print(report)
        if off:
            sys.exit(1)
    elif a.cmd == "backtest":
        matches, _ = load()
        print("Rank correlation with the next five innings (higher is better)")
        for k, r in rate(matches).items():
            for kind, x in backtest.backtest(r).items():
                print(f"{k:4} {kind:5} innings {x['innings']:5}  rating {x['form']:+.3f}  average {x['average']:+.3f}  rate {x['rate']:+.3f}")
    elif a.cmd == "tune":
        matches, names = load()
        local = export.locals_(matches, people())
        backtest.tune(matches, local)
        names = {p: people().get(p, {}).get("name", n) for p, n in names.items()}
        for f in config.FORMATS:
            backtest.leaders(matches, local, names, f)


if __name__ == "__main__":
    main()
