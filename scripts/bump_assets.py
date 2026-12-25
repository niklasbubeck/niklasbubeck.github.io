#!/usr/bin/env python3
"""Bump the ?v= stamp on the site's own stylesheets and scripts in index.html and legal.html.

GitHub Pages serves every file with Cache-Control: max-age=600 and the asset
tags carry no fingerprint, so a returning browser keeps the old CSS and JS for
ten minutes after a deploy — which looks exactly like the deploy not happening.
Bumping the stamp makes each release a new URL, so the moment a browser has the
new index.html it is guaranteed to fetch the new assets with it.

All stamped assets share one number. Run before committing a change to any of
them (styles.css, journey.css, mobile.css, journey.js, script.js, carousel.js,
research-viz.js).
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGES = [ROOT / "index.html", ROOT / "legal.html"]
ASSET = r'(?:styles|journey|mobile)\.css|(?:journey|script|carousel)\.js'


def main():
    texts = {p: p.read_text(encoding="utf-8") for p in PAGES}
    stamps = [int(m) for t in texts.values() for m in re.findall(rf'(?:{ASSET})\?v=(\d+)', t)]
    if not stamps:
        print("no ?v= stamps found on the site assets", file=sys.stderr)
        return 1
    nxt = max(stamps) + 1
    for page, text in texts.items():
        page.write_text(re.sub(rf'({ASSET})\?v=\d+', rf'\1?v={nxt}', text), encoding="utf-8")
    print(f"site assets stamped v={nxt}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
