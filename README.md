# axion-history

An interactive history of the axion in six acts, built as the seed of a personal blog.

- **Timeline view.** One row per act on a shared time axis. Scroll sideways; the edges blur
  so papers fade as they leave view. Click an act to list its papers; click a paper to
  centre it. The 1986–2005 stretch is compressed and hatched so the axis stays honest
  about the gap.
- **All papers view.** Every paper in one table. Click any column header to sort (date,
  title, authors, journal, affiliation, act, link). Search and filter by act.

No framework and no build tooling beyond one small Python script.

## Run it

```bash
python3 scripts/build.py          # data/papers.json -> site/data.js
open site/index.html              # works straight from disk
# or: python3 -m http.server -d site 8000
```

## Edit the content

All content is in `data/papers.json`: the acts, the papers, and the timeline settings
(start, end, pixels per year, compressed gaps). After editing, run `scripts/build.py`.

Dates are `YYYY-MM` or `YYYY`. Each paper has `"verified": false` until you have checked it
(see `notes/verification.md`).

## Layout

```
data/papers.json          source of truth for acts and papers
scripts/build.py          validates the JSON and writes site/data.js
scripts/verify_inspire.py compares entries against INSPIRE (run on your machine)
site/                     the website: index.html, style.css, app.js, data.js (generated)
notes/                    narrative and verification checklist
outputs/                  screenshots and generated reports
.github/workflows/        deploys site/ to GitHub Pages on push to main
```

## Publish

Create the repo, push, then in the repo's Settings → Pages set the source to
"GitHub Actions". The workflow in `.github/workflows/pages.yml` does the rest.

## Moving into the blog later

`site/` is plain HTML, CSS and JS, so it can sit at a path of the blog (for example
`/axion/`) as it is, or be wrapped by a static site generator. The data lives apart from the
presentation, so a future post can reuse `data/papers.json`.
