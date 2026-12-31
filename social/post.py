"""The weekly rankings post.

python social/post.py draw <folder>   turn the pages from cards.mjs into pictures
python social/post.py send <folder>   post them to the Facebook Page and the Instagram account linked to it

Needs one secret, META_PAGE_TOKEN: a Page access token. The page and its Instagram account are looked up
with it. data/social/last.json remembers what has gone out, so a week is never posted twice.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LAST = ROOT / "data/social/last.json"
GRAPH = "https://graph.facebook.com/v27.0/"


def draw(folder):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch()
        g = b.new_page(viewport=dict(width=1080, height=1350))
        for f in sorted(folder.glob("*.html")):
            g.goto(f.resolve().as_uri())
            g.evaluate("document.fonts.ready")
            wide = g.evaluate("Math.max(document.documentElement.scrollWidth, ...[...document.querySelectorAll('li,.one')].map(x => x.scrollWidth + 72))")
            if wide > 1080:
                raise SystemExit(f"{f.name}: a name does not fit")
            g.screenshot(path=str(f.with_suffix(".jpg")), type="jpeg", quality=92)      # Instagram takes JPEG only
        b.close()


def call(path, token, fields=None, file=None):
    """One Graph API request. The token travels in a header, never in an address or a log line."""
    head, body = {"Authorization": f"Bearer {token}"}, None
    if file:
        mark = uuid.uuid4().hex
        part = lambda n, v: f'--{mark}\r\nContent-Disposition: form-data; name="{n}"\r\n\r\n{v}\r\n'.encode()
        body = b"".join(part(k, v) for k, v in (fields or {}).items()) + f'--{mark}\r\nContent-Disposition: form-data; name="source"; filename="{file.name}"\r\nContent-Type: image/jpeg\r\n\r\n'.encode() + file.read_bytes() + f"\r\n--{mark}--\r\n".encode()
        head["Content-Type"] = f"multipart/form-data; boundary={mark}"
    elif fields is not None:
        body = urllib.parse.urlencode(fields).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(GRAPH + path, body, head), timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as err:
        try:
            why = json.load(err)["error"]["message"]
        except Exception:
            why = err.reason
        raise SystemExit(f"Meta refused {path.split('?')[0]}: {why}")


def facebook(page, token, pics, text, call=call):
    ids = [call(f"{page}/photos", token, {"published": "false"}, p)["id"] for p in pics]
    return call(f"{page}/feed", token, {"message": text, **{f"attached_media[{i}]": json.dumps({"media_fbid": x}) for i, x in enumerate(ids)}})["id"]


def instagram(ig, token, urls, text, call=call, wait=time.sleep):
    def ready(box):
        for _ in range(30):
            s = call(f"{box}?fields=status_code", token).get("status_code")
            if s == "FINISHED":
                return box
            if s in ("ERROR", "EXPIRED"):
                raise SystemExit(f"Instagram could not read the pictures ({s})")
            wait(4)
        raise SystemExit("Instagram took too long to read the pictures")
    if len(urls) == 1:
        box = call(f"{ig}/media", token, {"image_url": urls[0], "caption": text})["id"]
    else:
        kids = [ready(call(f"{ig}/media", token, {"image_url": u, "is_carousel_item": "true"})["id"]) for u in urls]
        box = call(f"{ig}/media", token, {"media_type": "CAROUSEL", "children": ",".join(kids), "caption": text})["id"]
    return call(f"{ig}/media_publish", token, {"creation_id": ready(box)})["id"]


def send(folder, call=call, last=LAST, wait=time.sleep):
    token = os.environ.get("META_PAGE_TOKEN", "").strip()
    if not token:
        raise SystemExit("META_PAGE_TOKEN is not set, nothing was posted")
    week, text, pics = (folder / "week.txt").read_text(), (folder / "caption.txt").read_text(), sorted(folder.glob("*.jpg"))
    done = json.loads(last.read_text()) if last.exists() else {}
    if done.get("week") != week:
        done = {"week": week}

    def note(**k):
        done.update(k)
        last.parent.mkdir(parents=True, exist_ok=True)
        last.write_text(json.dumps(done))

    me = call("me?fields=id,name,instagram_business_account", token)
    if "facebook" in done:
        print("Facebook: already posted this week")
    else:
        note(facebook=facebook(me["id"], token, pics, text, call))
        print(f"Facebook: posted to {me.get('name')}")
    ig = me.get("instagram_business_account", {}).get("id")
    if not ig:
        print("Instagram: no professional account is linked to this page")
    elif "instagram" in done:
        print("Instagram: already posted this week")
    else:
        note(instagram=instagram(ig, token, [f"{os.environ['PICTURES'].rstrip('/')}/{p.name}" for p in pics], text, call, wait))
        print("Instagram: posted")


if __name__ == "__main__":
    {"draw": draw, "send": send}[sys.argv[1]](Path(sys.argv[2]))
