"""Shared helpers for the scripts that write generated content into index.html."""
import datetime
import json
import re
import ssl
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / "index.html"
SITEMAP = ROOT / "sitemap.xml"
DATA = ROOT / "data"
CACHE = DATA / "cache.json"
SITE = "https://niklasbubeck.com/"
AGENT = {"User-Agent": "niklasbubeck.com build script"}


def fetch(url, headers=None, timeout=60):
    req = urllib.request.Request(url, headers={**AGENT, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout, context=ssl.create_default_context()) as r:
        return r.read()


def load(path):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def save_cache(cache):
    CACHE.write_text(json.dumps(cache, indent=1, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8")


def splice(src, name, payload, note=""):
    """Replace what stands between <!-- NAME:START ... --> and <!-- NAME:END -->."""
    pat = re.compile(rf"([ \t]*<!-- {re.escape(name)}:START[^>]*-->).*?([ \t]*<!-- {re.escape(name)}:END -->)", re.S)
    if not pat.search(src):
        raise SystemExit(f"marker pair not found in index.html: {name}")
    return pat.sub(lambda m: f"{m.group(1)}\n{payload}\n{m.group(2)}", src, count=1)


def stamp(src, day=None):
    """The footer's date and the copyright year: the day the content last changed."""
    day = day or datetime.date.today()
    src = re.sub(r'(<time id="last-updated" datetime=")[^"]*(">)[^<]*(</time>)',
                 lambda m: f"{m.group(1)}{day.isoformat()}{m.group(2)}{day:%B} {day.day}, {day.year}{m.group(3)}", src)
    src = re.sub(r'(<span id="copyright-year">)\d*(</span>)', rf"\g<1>{day.year}\g<2>", src)
    if SITEMAP.exists():
        xml = SITEMAP.read_text(encoding="utf-8")
        new = re.sub(rf"(<loc>{re.escape(SITE)}</loc>\s*<lastmod>)[^<]*", rf"\g<1>{day.isoformat()}", xml)
        if new != xml:
            SITEMAP.write_text(new, encoding="utf-8")
    return src


def write_index(original, src):
    """Write index.html only if the content changed; then, and only then, move the date."""
    if src == original:
        return False
    INDEX.write_text(stamp(src), encoding="utf-8")
    return True
