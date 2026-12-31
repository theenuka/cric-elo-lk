"""The weekly post: right pictures, right caption, and never the same week twice."""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "social"))
import post  # noqa: E402

DATA = ROOT / "data/site/players.json"


@pytest.mark.skipif(not shutil.which("node") or not DATA.exists(), reason="needs Node.js and site data")
def test_cards_follow_the_rankings(tmp_path):
    seen = set()
    for day in ("2027-03-01", "2027-03-08", "2027-03-15"):
        r = subprocess.run(["node", "social/cards.mjs", str(tmp_path / "o")], cwd=ROOT, capture_output=True, text=True, env={**os.environ, "SITE": "https://example.lk/", "TODAY": day})
        assert r.returncode == 0, r.stderr
        text = (tmp_path / "o/caption.txt").read_text()
        fmt = next(f for f, n in (("t20", "T20"), ("od", "List A"), ("fc", "First-class")) if text.startswith(n))
        seen.add(fmt)
        first = next(p for p in json.loads(DATA.read_text()) if p["f"].get(fmt, {}).get("bat", {}).get("rk") == 1)
        assert f"1. {first['name']}" in text and str(first["f"][fmt]["bat"]["p"]) in text
        assert "https://example.lk/rankings/" in text and len(text) < 2200      # Instagram's limit
        assert "undefined" not in text + "".join(f.read_text() for f in (tmp_path / "o").glob("*.html"))
    assert len(seen) == 3      # quiet weeks take turns


def fake(log, fail=()):
    def call(path, token, fields=None, file=None):
        log.append((path, fields))
        if any(f in path for f in fail):
            raise SystemExit("refused")
        if path.startswith("me?"):
            return {"id": "PAGE", "name": "Cric Elo LK", "instagram_business_account": {"id": "IG"}}
        if "status_code" in path:
            return {"status_code": "FINISHED"}
        return {"id": f"x{len(log)}"}
    return call


def test_send_once_a_week(tmp_path, monkeypatch):
    out, last = tmp_path / "out", tmp_path / "last.json"
    out.mkdir()
    for n in "123":
        (out / f"{n}.jpg").write_bytes(b"x")
    (out / "caption.txt").write_text("hello")
    (out / "week.txt").write_text("2970")
    monkeypatch.setenv("META_PAGE_TOKEN", "t")
    monkeypatch.setenv("PICTURES", "https://pics/")
    log = []
    with pytest.raises(SystemExit):
        post.send(out, fake(log, fail=("IG/media_publish",)), last, lambda s: None)
    assert "facebook" in json.loads(last.read_text()) and "instagram" not in json.loads(last.read_text())
    log.clear()
    post.send(out, fake(log), last, lambda s: None)      # only what is missing goes out
    assert not any("feed" in p for p, _ in log) and sum("media_publish" in p for p, _ in log) == 1
    assert [f["image_url"] for p, f in log if f and "image_url" in f] == [f"https://pics/{n}.jpg" for n in "123"]
    log.clear()
    post.send(out, fake(log), last, lambda s: None)
    assert len(log) == 1      # nothing left to do this week


def test_no_token_no_post(tmp_path, monkeypatch):
    monkeypatch.delenv("META_PAGE_TOKEN", raising=False)
    with pytest.raises(SystemExit):
        post.send(tmp_path, fake([]), tmp_path / "last.json")
