#!/usr/bin/env python3
"""Write the Publications section, its JSON-LD and the citation tiles into index.html.

The slides are plain HTML in the page: search engines and visitors without
JavaScript see every paper, and a visit asks no other server for anything.
carousel.js only adds the arrows, dots and keys on top.

Sources: the paper list, venues and citation counts come from Semantic Scholar;
author names from arXiv (Semantic Scholar spells some of them wrongly); order,
summaries, links and venue names from data/papers.json. The first page of each
paper becomes a small picture in assets/previews/papers (needs pdftoppm and
Pillow; without them the slide shows a tile with the venue instead).

Safe by design: if the paper list cannot be fetched, it exits non-zero WITHOUT
writing, so a rate-limited API can never blank out good content.
"""
import html
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
import xml.etree.ElementTree as ET
from pathlib import Path

from sitelib import CACHE, DATA, INDEX, ROOT, SITE, fetch, load, save_cache, splice, write_index

AUTHOR_ID = "2372230806"
ME = "Niklas Bubeck"
PERSON_ID = SITE + "#niklas-bubeck"
FIELDS = ",".join([
    "name", "paperCount", "citationCount", "hIndex",
    "papers.title", "papers.authors", "papers.venue", "papers.year", "papers.citationCount",
    "papers.url", "papers.externalIds", "papers.paperId", "papers.openAccessPdf",
])
API = f"https://api.semanticscholar.org/graph/v1/author/{AUTHOR_ID}?fields={FIELDS}"
PREVIEWS = ROOT / "assets" / "previews" / "papers"
PREVIEW_W = 480          # shown at 240 px, sharp on high-density screens
esc = html.escape


# ---- collect -------------------------------------------------------------

def norm(title):
    return re.sub(r"[^a-z0-9]+", " ", (title or "").lower()).strip()


def arxiv_id(p):
    ext = p.get("externalIds") or {}
    if ext.get("ArXiv"):
        return ext["ArXiv"]
    m = re.match(r"10\.48550/arxiv\.(.+)", ext.get("DOI") or "", re.I)
    return m.group(1) if m else None


def published(p):
    return (p.get("venue") or "").strip() not in ("", "arXiv.org")


def dedupe(papers):
    """Semantic Scholar keeps preprint, renamed preprint and published version of
    one work as separate papers. Entries that share a title or an arXiv id are one
    work: the published version wins, with the highest citation count of the group."""
    groups = []
    for p in papers:
        if not p.get("title"):
            continue
        keys = {k for k in (norm(p["title"]), arxiv_id(p)) if k}
        group = {"keys": keys, "papers": [p]}
        rest = []
        for g in groups:
            if g["keys"] & keys:
                group["keys"] |= g["keys"]
                keys = group["keys"]
                group["papers"] += g["papers"]
            else:
                rest.append(g)
        groups = rest + [group]
    out = []
    for g in groups:
        win = max(g["papers"], key=lambda p: (published(p), p.get("citationCount") or 0))
        ids = [arxiv_id(p) for p in g["papers"] if arxiv_id(p)]
        out.append(dict(win, citationCount=max(p.get("citationCount") or 0 for p in g["papers"]),
                        arxiv=ids[0] if ids else None))
    return out


def from_arxiv(ids):
    """Names and abstracts for papers the cache does not know yet."""
    ns = {"a": "http://www.w3.org/2005/Atom"}
    feed = ET.fromstring(fetch("https://export.arxiv.org/api/query?max_results=100&id_list=" + ",".join(ids)))
    found = {}
    for e in feed.findall("a:entry", ns):
        key = re.sub(r"v\d+$", "", e.findtext("a:id", "", ns).rsplit("/abs/", 1)[-1])
        names = []
        for n in (" ".join(a.findtext("a:name", "", ns).split()) for a in e.findall("a:author", ns)):
            # arXiv's feed splits a name like "Chen Chen" in two
            if names and n and " " not in n and " " not in names[-1]:
                names[-1] += " " + n
            elif n:
                names.append(n)
        found[key] = {"authors": names, "abstract": " ".join(e.findtext("a:summary", "", ns).split())}
    return found


def s2_summary(paper_id):
    for wait in (0, 5, 15, 30):
        time.sleep(wait)
        try:
            d = json.loads(fetch(f"https://api.semanticscholar.org/graph/v1/paper/{paper_id}?fields=tldr"))
            return (d.get("tldr") or {}).get("text")
        except Exception:                        # noqa: BLE001 — rate limit: try again
            continue
    return None


def make_preview(url, target):
    """First page of the PDF as a small WebP."""
    try:
        from PIL import Image
    except ImportError:
        return False
    if not shutil.which("pdftoppm"):
        return False
    with tempfile.TemporaryDirectory() as tmp:
        try:
            pdf = Path(tmp) / "paper.pdf"
            pdf.write_bytes(fetch(url, timeout=180))
            subprocess.run(["pdftoppm", "-f", "1", "-l", "1", "-singlefile", "-png", "-scale-to-x", str(PREVIEW_W * 2),
                            "-scale-to-y", "-1", str(pdf), str(Path(tmp) / "page")], check=True, timeout=180)
            page = Image.open(Path(tmp) / "page.png").convert("RGB")
        except Exception as e:                   # noqa: BLE001
            print(f"  no preview from {url}: {e}", file=sys.stderr)
            return False
        # the frame is 3:4, a page is a little taller: keep the top
        w, h = page.size
        page = page.crop((0, 0, w, min(h, round(w * 4 / 3)))).resize((PREVIEW_W, round(PREVIEW_W * 4 / 3)), Image.LANCZOS)
        page.save(target, "WEBP", quality=82, method=6)
    return True


def collect(papers, conf, cache):
    known = cache.setdefault("papers", {})
    missing = [p["arxiv"] for p in papers if p["arxiv"] and not known.get(p["arxiv"], {}).get("authors")]
    if missing:
        try:
            for k, v in from_arxiv(missing).items():
                known.setdefault(k, {}).update(v)
        except Exception as e:                   # noqa: BLE001
            print(f"arXiv not reachable ({e}); using Semantic Scholar's names", file=sys.stderr)

    out = []
    for p in papers:
        key = p["arxiv"] or p["paperId"]
        own = conf["papers"].get(key, {})
        info = known.setdefault(key, {})
        ext = p.get("externalIds") or {}
        doi = ext.get("DOI") or ""
        journal = doi if doi and not doi.lower().startswith("10.48550/") else None
        names = info.get("authors") or [a["name"] for a in p.get("authors") or [] if a.get("name")]
        venue = conf["venues"].get(p.get("venue") or "arXiv.org", {})

        summary = own.get("summary") or info.get("tldr")
        if not summary:
            info["tldr"] = summary = s2_summary(p["paperId"])
        if not summary and info.get("abstract"):
            summary = " ".join(re.split(r"(?<=[.!?]) ", info["abstract"])[:2])

        open_pdf = (p.get("openAccessPdf") or {}).get("url") or ""
        arxiv_pdf = f"https://arxiv.org/pdf/{p['arxiv']}" if p["arxiv"] else ""
        preview = PREVIEWS / f"{key}.webp"
        if not preview.exists() and (arxiv_pdf or open_pdf):
            make_preview(arxiv_pdf or open_pdf, preview)

        out.append({
            "key": key,
            "title": " ".join(p["title"].split()),
            "authors": [conf["names"].get(n, n) for n in names],
            "venue": own.get("venue") or venue.get("name") or p.get("venue"),
            "tile": own.get("tile") or venue.get("tile") or (p.get("venue") or "Paper"),
            "preprint": not (own.get("venue") or published(p)),
            "journal": bool(journal) or "Transactions" in (p.get("venue") or ""),
            "year": own.get("year") or p.get("year") or "",
            "posted": p.get("year") or "",
            "cites": p.get("citationCount") or 0,
            "summary": summary or "",
            "page": f"https://doi.org/{journal}" if journal else
                    f"https://arxiv.org/abs/{p['arxiv']}" if p["arxiv"] else p.get("url"),
            "pdf": (open_pdf if journal else "") or arxiv_pdf or open_pdf,
            "project": own.get("project"),
            "code": own.get("code"),
            "preview": preview.relative_to(ROOT).as_posix() if preview.exists() else None,
            "doi": doi,
        })

    first = {k: i for i, k in enumerate(conf["first"])}
    out.sort(key=lambda p: (first.get(p["key"], len(first)), -int(p["posted"] or 0), -p["cites"], p["title"]))
    return out


# ---- render --------------------------------------------------------------

def authors_html(names):
    """The byline. A long one also gets a short form (first three authors, Niklas,
    the last author) that mobile.css shows on phones."""
    mark = lambda n: f"<strong>{esc(n)}</strong>" if n == ME else esc(n)
    full = ", ".join(mark(n) for n in names)
    if len(names) <= 6:
        return full
    keep = sorted({0, 1, 2, len(names) - 1} | ({names.index(ME)} if ME in names else set()))
    parts = []
    for k, i in enumerate(keep):
        if k and i - keep[k - 1] > 1:
            parts.append("…")
        parts.append(mark(names[i]))
    return (f'<span class="pub-authors-full">{full}</span>'
            f'<span class="pub-authors-short">{", ".join(parts)}</span>')


def link(url, icon, text, primary=False):
    cls = "pub-slide-link pub-slide-link-primary" if primary else "pub-slide-link"
    return (f'<a href="{esc(url)}" class="{cls}" target="_blank" rel="noopener">'
            f'<i class="{icon}" aria-hidden="true"></i> {text}</a>')


def slide(p, i, total):
    links = []
    if p["pdf"]:
        links.append(link(p["pdf"], "fas fa-file-pdf", "PDF", primary=True))
    if p["project"]:
        links.append(link(p["project"], "fas fa-external-link-alt", "Project page"))
    if p["code"]:
        links.append(link(p["code"], "fab fa-github", "Code"))
    cites = f'<i class="fas fa-quote-left" aria-hidden="true"></i> {p["cites"]} citation{"" if p["cites"] == 1 else "s"}' if p["cites"] else ""
    figure = (f'<img src="{esc(p["preview"])}" alt="" width="480" height="640" loading="lazy" decoding="async">' if p["preview"] else
              f'<div class="publication-slide-figure-placeholder"><span class="publication-slide-venue-acronym">{esc(p["tile"])}</span></div>')
    summary = f'\n            <p class="publication-slide-tldr">{esc(p["summary"])}</p>' if p["summary"] else ""
    return f'''    <div class="publication-slide" role="group" aria-roledescription="slide" aria-label="Publication {i} of {total}">
        <div class="publication-slide-figure">{figure}</div>
        <div class="publication-slide-content">
            <p class="publication-slide-meta">{esc(p["venue"])} · {p["year"]}</p>
            <h3 class="publication-slide-title"><a href="{esc(p["page"])}" target="_blank" rel="noopener">{esc(p["title"])}</a></h3>
            <p class="publication-slide-authors">{authors_html(p["authors"])}</p>{summary}
            <div class="publication-slide-footer">
                <span class="publication-slide-citations">{cites}</span>
                <div class="publication-slide-links">{"".join(links)}</div>
            </div>
        </div>
    </div>'''


def render_stats(papers, prof):
    tiles = [
        (prof.get("citationCount") or sum(p["cites"] for p in papers), "Citations"),
        (prof.get("hIndex") or 0, "h-index"),
        (len(papers), "Papers"),
        (sum(1 for p in papers if p["authors"][:1] == [ME]), "First author"),
    ]
    return "\n".join(f'''                    <div class="stat-item">
                        <div class="stat-number">{n}</div>
                        <div class="stat-label">{esc(label)}</div>
                    </div>''' for n, label in tiles)


def render_jsonld(papers):
    items = []
    for i, p in enumerate(papers, 1):
        art = {
            "@type": "ScholarlyArticle", "position": i, "name": p["title"], "headline": p["title"], "url": p["page"],
            "author": [{"@id": PERSON_ID, "@type": "Person", "name": n} if n == ME else {"@type": "Person", "name": n}
                       for n in p["authors"]],
            "datePublished": str(p["posted"]),
        }
        if not p["preprint"]:
            art["isPartOf"] = {"@type": "Periodical" if p["journal"] else "CreativeWork",
                               "name": p["venue"]}
        if p["doi"]:
            art["sameAs"] = f"https://doi.org/{p['doi']}"
        items.append(art)
    doc = {"@context": "https://schema.org", "@type": "ItemList", "name": f"Publications by {ME}",
           "numberOfItems": len(items), "mainEntityOfPage": SITE, "about": {"@id": PERSON_ID}, "itemListElement": items}
    body = json.dumps(doc, indent=1, ensure_ascii=False).replace("</", "<\\/")
    return f'    <script type="application/ld+json">\n{body}\n    </script>'


def main():
    try:
        prof = json.loads(fetch(API))
        papers = dedupe(prof.get("papers") or [])
    except Exception as e:                       # noqa: BLE001
        print(f"fetch/parse failed ({type(e).__name__}: {e}) — index.html left untouched", file=sys.stderr)
        return 1
    if not papers:
        print("API returned zero papers — index.html left untouched", file=sys.stderr)
        return 1

    cache = load(CACHE)
    papers = collect(papers, load(DATA / "papers.json"), cache)
    save_cache(cache)

    original = INDEX.read_text(encoding="utf-8")
    slides = "\n".join(slide(p, i, len(papers)) for i, p in enumerate(papers, 1))
    src = splice(original, "PUBLICATIONS", slides)
    src = splice(src, "PUBLICATIONS-JSONLD", render_jsonld(papers))
    src = splice(src, "STATS", render_stats(papers, prof))
    print(f"{'wrote' if write_index(original, src) else 'no change:'} {len(papers)} publications")
    return 0


if __name__ == "__main__":
    sys.exit(main())
