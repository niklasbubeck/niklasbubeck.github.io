# niklasbubeck.com

My personal website: a static page on GitHub Pages, without a framework or a build step for the page itself.

The site reads as one flight from Earth to Neptune. On a desktop you travel sideways from planet to planet (wheel, arrow keys, swipe or menu); on phones and upright tablets the same trip runs top to bottom. Visitors who prefer reduced motion, choose the list view in the navbar (desktop only) or have no JavaScript get a plain page with the same content.

## Files

| | |
|---|---|
| `index.html` | the whole page |
| `styles.css` | the plain page, fonts and icons |
| `journey.css`, `journey.js` | the planet journey |
| `mobile.css` | phones and tablets |
| `carousel.js` | arrows and dots for papers and projects |
| `script.js` | menu, dark mode, contact form |
| `research-viz.js`, `assets/vendor/` | the 3D scenes in Research (three.js), loaded on desktop only |
| `legal.html` | legal notice and privacy |

The page loads nothing from other servers.

## Publications and projects

Both sections are generated into `index.html`, between the `START` and `END` comments. Do not edit there; edit these files instead:

- `data/papers.json`: order, summaries, venue names, project and code links
- `data/projects.json`: titles, texts and order

Then run

```
python3 scripts/build_publications.py   # Semantic Scholar and arXiv
python3 scripts/build_projects.py       # GitHub
```

A GitHub Action does the same every Monday, so new papers, citation counts and stars appear on their own. The preview pictures need `pdftoppm`, Chrome and Pillow.

News, About and Contact are written by hand in `index.html`.

## Working on it

```
python3 -m http.server          # preview at http://localhost:8000
python3 scripts/bump_assets.py  # before committing a change to a .css or .js file
```

## License

The code is under the [MIT License](LICENSE). This does not cover the texts, the photo, or the previews of papers and project pages in `assets/`. Fonts and icons have their own licenses, see `assets/fonts/LICENSES.txt`.
