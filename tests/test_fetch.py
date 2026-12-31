"""Only new matches should start an update."""
import io
import threading
import zipfile
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from cricelo import __main__ as app


@pytest.fixture
def cricsheet(tmp_path, monkeypatch):
    files, hits = {k: {"1.json": "{}"} for k in app.config.TOURNAMENTS}, []

    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            fs = files[self.path.strip("/").split("_")[0]]
            tag = f'"{hash(tuple(sorted(fs.items())))}"'
            same = self.headers.get("If-None-Match") == tag
            hits.append(304 if same else 200)
            self.send_response(hits[-1])
            self.send_header("ETag", tag)
            self.end_headers()
            if not same:
                b = io.BytesIO()
                with zipfile.ZipFile(b, "w") as z:
                    z.writestr("README.txt", "x")
                    for n, t in fs.items():
                        z.writestr(n, t)
                self.wfile.write(b.getvalue())

        def log_message(self, *a):
            pass

    s = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    monkeypatch.setattr(app, "SOURCE", f"http://127.0.0.1:{s.server_port}")
    monkeypatch.setattr(app, "RAW", tmp_path)
    yield files, hits, tmp_path
    s.shutdown()


def test_downloads_only_what_changed(cricsheet):
    files, hits, raw = cricsheet
    assert app.fetch() == 4 and hits == [200] * 4
    assert app.fetch() == 0 and hits[4:] == [304] * 4
    files["mlt"]["2.json"] = "{}"                       # a new match
    assert app.fetch() == 1 and hits[8:].count(200) == 1
    files["mct"]["1.json"] = '{"corrected": 1}'         # a corrected scorecard
    assert app.fetch() == 1
    del files["mlt"]["1.json"]                          # a withdrawn match
    assert app.fetch() == 1 and [p.name for p in (raw / "mlt").glob("*.json")] == ["2.json"]
