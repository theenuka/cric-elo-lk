"""python -m cricelo fetch | import | sample | build | backtest | tune | freeze"""
import argparse
import itertools
import json
import os
import shutil
import sys
import time
import urllib.error
import urllib.request
import zipfile
from io import BytesIO
from pathlib import Path

from . import checks, config, export, parse, sample
from .backtest import backtest
from .ratings import Ratings

ROOT = Path(__file__).resolve().parent.parent
RAW, SITE = ROOT / "data/raw", ROOT / "data/site"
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


def fetch():
    """Ask Cricsheet for each tournament, but only download the ones that changed."""
    memo = RAW / ".etags"
    tags, changed = json.loads(memo.read_text()) if memo.exists() else {}, 0
    for key in config.TOURNAMENTS:
        head = {"User-Agent": "cric-elo-lk (github.com/theenuka)"}
        if key in tags and any((RAW / key).glob("*.json")):
            head |= {h: v for h, v in zip(("If-None-Match", "If-Modified-Since"), tags[key]) if v}
        for wait in (5, 30, None):
            try:
                with urllib.request.urlopen(urllib.request.Request(f"{SOURCE}/{key}_json.zip", headers=head), timeout=60) as r:
                    changed += unpack(key, r.read())
                    tags[key] = [r.headers.get("ETag"), r.headers.get("Last-Modified")]
                break
            except urllib.error.HTTPError as err:
                if err.code == 304:
                    print(f"{key}: no change")
                    break
                if wait is None or err.code < 500:
                    raise
            except (urllib.error.URLError, TimeoutError, zipfile.BadZipFile):
                if wait is None:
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


def rate(matches, frozen=True):
    f = ROOT / "data/scale.json"
    scale = json.loads(f.read_text()) if frozen and f.exists() else {}
    out = {k: Ratings(matches, k, scale.get(k)) for k in config.FORMATS if any(m.fmt == k for m in matches)}
    return out


def load():
    matches, names = parse.load(RAW)
    if not matches:
        sys.exit(f"No matches in {RAW}. Run `fetch`, or put the Cricsheet JSON files there.")
    return matches, names


def main():
    ap = argparse.ArgumentParser(prog="cricelo")
    ap.add_argument("cmd", choices=["build", "sample", "fetch", "import", "backtest", "tune", "freeze"])
    ap.add_argument("files", nargs="*", help="zips to import")
    ap.add_argument("--force", action="store_true", help="publish even if the checks complain")
    a = ap.parse_args()

    if a.cmd == "sample":
        shutil.rmtree(RAW, ignore_errors=True)
        _, n = sample.write(RAW)
        (RAW / "SAMPLE").write_text("made-up data\n")
        print(f"{n} made-up matches written")
    elif a.cmd == "fetch":
        real_only()
        RAW.mkdir(parents=True, exist_ok=True)
        tell("new", fetch())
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
        known = json.loads((ROOT / "names.json").read_text())
        P, meta, _ = export.build(ratings, names, clubs, photos, not real, tmp, known)
        if real and set(known) - set(names):
            print("names.json has ids that are not in the data:", ", ".join(sorted(set(known) - set(names))))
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
    elif a.cmd == "backtest":
        matches, _ = load()
        print("Rank correlation with the next innings (higher is better)")
        for k, r in rate(matches).items():
            for kind, x in backtest(r).items():
                show = lambda v: "  -  " if v is None else f"{v:+.3f}"
                print(f"{k:4} {kind:5} innings {x['innings']:5}  rating {show(x['rating'])}  average {show(x['average'])}  rate {show(x['rate'])}")
    elif a.cmd == "tune":
        matches, _ = load()
        for share, decay in itertools.product((1.0, .75, .5, .35), (.93, .95, .97)):
            config.WICKET_SHARE = share
            row = []
            for k in config.FORMATS:
                config.FORMATS[k]["decay"] = decay
                if any(m.fmt == k for m in matches):
                    b = backtest(Ratings(matches, k))
                    row += [b["bat"]["rating"] or 0, b["bowl"]["rating"] or 0]
            print(f"wicket share {share:.2f} decay {decay:.2f} mean {sum(row) / len(row):+.4f}  " + " ".join(f"{x:+.3f}" for x in row))


if __name__ == "__main__":
    main()
