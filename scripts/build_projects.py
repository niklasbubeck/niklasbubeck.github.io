#!/usr/bin/env python3
"""Write the Projects section into index.html, and the project pages into sitemap.xml.

Lists every public repository with GitHub Pages switched on. Titles, texts and
order come from data/projects.json; stars, forks, language and dates from GitHub.
Each site is photographed once (assets/previews/sites, needs Chrome and Pillow)
and again only after its repository has received a new push.

If GitHub cannot be reached it exits non-zero WITHOUT writing.
"""
import datetime
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from sitelib import CACHE, DATA, INDEX, ROOT, SITE, SITEMAP, fetch, load, save_cache, splice, write_index

USER = "niklasbubeck"
PREVIEWS = ROOT / "assets" / "previews" / "sites"
VIEW_W, VIEW_H = 1080, 1440     # what a desktop window shows of the site
PREVIEW_W = 480                 # shown at 240 px, sharp on high-density screens
esc = html.escape


def repos():
    token = os.environ.get("GITHUB_TOKEN")
    head = {"Accept": "application/vnd.github+json", **({"Authorization": f"Bearer {token}"} if token else {})}
    return json.loads(fetch(f"https://api.github.com/users/{USER}/repos?per_page=100", head))


def photograph(url, target):
    try:
        from PIL import Image
    except ImportError:
        return False
    chrome = next((c for c in map(shutil.which, ("google-chrome", "chromium", "chromium-browser")) if c), None)
    if not chrome:
        return False
    with tempfile.TemporaryDirectory() as tmp:
        shot = Path(tmp) / "site.png"
        try:
            subprocess.run([chrome, "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
                            "--force-prefers-reduced-motion", f"--user-data-dir={tmp}/profile",
                            f"--window-size={VIEW_W},{VIEW_H + 120}", "--virtual-time-budget=8000", f"--screenshot={shot}", url],
                           check=True, timeout=120, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            img = Image.open(shot).convert("RGB")
        except Exception as e:                   # noqa: BLE001
            print(f"  no preview of {url}: {e}", file=sys.stderr)
            return False
        # (the window is asked for a little taller: Chrome keeps some of it for itself)
        h = min(img.height, round(img.width * 4 / 3))
        img.crop((0, 0, img.width, h)).resize((PREVIEW_W, round(PREVIEW_W * h / img.width)), Image.LANCZOS) \
           .save(target, "WEBP", quality=82, method=6)
    return True


def count(n, icon, word):
    if not n:
        return ""
    return (f'<span class="github-project-slide-stat"><i class="{icon}" aria-hidden="true"></i> '
            f'<span class="github-project-slide-stat-value">{n}</span> {word}{"" if n == 1 else "s"}</span>')


def slide(p, i, total):
    figure = (f'<img src="{esc(p["preview"])}" alt="" width="480" height="640" loading="lazy" decoding="async">' if p["preview"] else
              f'<div class="github-project-slide-figure-placeholder"><span class="github-project-slide-name-acronym">{esc(p["title"][:1])}</span></div>')
    stats = count(p["stars"], "fas fa-star", "star") + count(p["forks"], "fas fa-code-branch", "fork")
    return f'''    <div class="github-project-slide" role="group" aria-roledescription="slide" aria-label="Project {i} of {total}">
        <div class="github-project-slide-figure">{figure}</div>
        <div class="github-project-slide-content">
            <p class="github-project-slide-meta">{esc(" · ".join(p["meta"]))}</p>
            <h3 class="github-project-slide-title"><a href="{esc(p["site"])}" target="_blank" rel="noopener">{esc(p["title"])}</a></h3>
            <p class="github-project-slide-description">{esc(p["text"])}</p>
            <div class="github-project-slide-footer">
                <span class="github-project-slide-stats">{stats}</span>
                <div class="github-project-slide-links"><a href="{esc(p["site"])}" class="pub-slide-link pub-slide-link-primary" target="_blank" rel="noopener"><i class="fas fa-external-link-alt" aria-hidden="true"></i> View site</a><a href="{esc(p["repo"])}" class="pub-slide-link" target="_blank" rel="noopener"><i class="fab fa-github" aria-hidden="true"></i> Code</a></div>
            </div>
        </div>
    </div>'''


def write_sitemap(projects):
    xml = SITEMAP.read_text(encoding="utf-8")
    entries = "".join(f"    <url>\n        <loc>{esc(p['site'])}</loc>\n        <lastmod>{p['pushed'][:10]}</lastmod>\n    </url>\n"
                      for p in projects)
    new = re.sub(r"(<!-- PROJECTS:START -->\n).*?(    <!-- PROJECTS:END -->)", lambda m: m.group(1) + entries + m.group(2), xml, flags=re.S)
    if new != xml:
        SITEMAP.write_text(new, encoding="utf-8")


def main():
    conf = load(DATA / "projects.json")
    try:
        found = [r for r in repos() if r.get("has_pages") and r["name"] not in conf["hide"]]
    except Exception as e:                       # noqa: BLE001
        print(f"GitHub not reachable ({type(e).__name__}: {e}) — index.html left untouched", file=sys.stderr)
        return 1
    if not found:
        print("GitHub returned no project sites — index.html left untouched", file=sys.stderr)
        return 1

    cache = load(CACHE)
    shots = cache.setdefault("sites", {})
    projects = []
    for r in found:
        name, own = r["name"], conf["projects"].get(r["name"], {})
        site = f"{SITE}{name}/"
        preview = PREVIEWS / f"{name}.webp"
        if (not preview.exists() or shots.get(name) != r["pushed_at"]) and photograph(site, preview):
            shots[name] = r["pushed_at"]
        licence = (r.get("license") or {}).get("spdx_id")
        when = datetime.date.fromisoformat(r["pushed_at"][:10])
        projects.append({
            "name": name, "site": site, "repo": r["html_url"], "pushed": r["pushed_at"],
            "title": own.get("title") or name,
            "text": own.get("text") or r.get("description") or "",
            "meta": [m for m in (f"Updated {when:%b %Y}", r.get("language"), licence if licence != "NOASSERTION" else None) if m],
            "stars": r["stargazers_count"], "forks": r["forks_count"],
            # the push date in the address: a new photo is a new file to the browser
            "preview": f"{preview.relative_to(ROOT).as_posix()}?v={re.sub('[^0-9]', '', shots.get(name, ''))[:12]}" if preview.exists() else None,
        })
    order = {n: i for i, n in enumerate(conf["order"])}
    projects.sort(key=lambda p: (order.get(p["name"], len(order)), -p["stars"], p["name"]))
    save_cache(cache)
    write_sitemap(projects)

    original = INDEX.read_text(encoding="utf-8")
    src = splice(original, "PROJECTS", "\n".join(slide(p, i, len(projects)) for i, p in enumerate(projects, 1)))
    print(f"{'wrote' if write_index(original, src) else 'no change:'} {len(projects)} projects")
    return 0


if __name__ == "__main__":
    sys.exit(main())
