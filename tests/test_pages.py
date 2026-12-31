"""Pages must build whatever mix of disciplines a player has."""
import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest

from cricelo import export, parse, sample
from cricelo.config import FORMATS
from cricelo.ratings import Ratings

ROOT = Path(__file__).resolve().parents[1]


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
def test_players_who_never_bat_or_bowl(tmp_path):
    raw = tmp_path / "raw"
    raw.mkdir()
    sample.write(raw)
    matches, names = parse.load(raw)
    export.build({f: Ratings(matches, f) for f in FORMATS}, names, {}, {}, False, tmp_path / "data/site")
    f = tmp_path / "data/site/players.json"
    ps = json.loads(f.read_text())
    keep = lambda p, kinds: {k: {x: v for x, v in p["f"][k].items() if x in kinds} for k in p["f"]}
    ps[0].update(f={k: v for k, v in keep(ps[0], ("field",)).items() if v}, role="none")
    k = next(iter(ps[1]["f"]))
    ps[1]["f"][k] = {x: v for x, v in ps[1]["f"][k].items() if x == "field"}
    f.write_text(json.dumps(ps))
    shutil.copytree(ROOT / "web", tmp_path / "web")
    shutil.copy(ROOT / "site.config.json", tmp_path)
    r = subprocess.run(["node", "web/build.mjs"], cwd=tmp_path, capture_output=True, text=True, env={**os.environ, "BASE_PATH": "/x"})
    assert r.returncode == 0, r.stderr
    pages = list((tmp_path / "dist/players").iterdir())
    assert len(pages) == len(ps)
    text = (tmp_path / "dist/players" / ps[0]["slug"] / "index.html").read_text()
    assert "Yet to bat or bowl" in text and "undefined" not in text and "NaN" not in text
