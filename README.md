# axion-history

**Axion Phystory**: an interactive history of the axion, told act by act

- **Timeline view.** One row per act on a shared time axis. Scroll sideways; the edges blur
  so papers fade as they leave view. Click an act to list its papers; click a paper to
  centre it. Empty stretches (1967–73, 1991–2005) are compressed and hatched so the axis stays faithful to the gap.
  Act chips above the timeline show or hide each act.
- **Research questions view.** Your open questions, each with its linked papers and the
  highlighted passages (with comments) that bear on it.
- **All papers view.** Every paper in one table. Click any column header to sort (date,
  title, authors, journal, affiliation, act, link). Search and filter by act.

## Run it

```bash
python3 scripts/build.py          # data/papers.json -> site/data.js
open site/index.html              # works straight from disk
# or: python3 -m http.server -d site 8000
```

## Edit the content

All content is in `data/papers.json`: the acts, the papers, and the timeline settings
(start, end, pixels per year, compressed gaps). After editing, run `scripts/build.py`.

### Edit mode (no JSON by hand)

Open the site with `?edit` on the end of the URL (`site/index.html?edit` locally, or
`…github.io/axion-history/?edit`). You get an edit bar at the bottom and an **Edit**
button on every paper and act:

- **Add / edit / delete papers** in a form. Leave the link blank to get an INSPIRE title
  search, and leave the ID blank to have one made for you.
- **Edit acts**: rename, reorder, add or remove them. Removing an act asks where its papers
  should go, so merging six acts into three takes a few clicks.
- **Research questions**: add, edit, reorder, and link papers to them (from the question or
  from the paper form).
- **Question descriptions** take light formatting (blank line = paragraph, `- ` bullets,
  `**bold**`, `*italic*`, `[link](https://…)`) and images: paste, drop or "Insert image…" in the
  question form. Images are stored in `papers.json` (large ones are shrunk to 1600 px wide) and
  dropped automatically when no description uses them. A file committed under `site/images/`
  also works: `![caption](images/plot.png)`.
- **Highlight & comment**: select text in a paper's role or note, or an act's summary, and a
  button appears. Comments can be tied to a question; visitors see the highlight and can click it.
- **Edit page text**: turns every fixed word on the page (title, byline, menu, buttons,
  "Act", column names…) into click-to-edit. **All page text** lists them in one form.
- Changes show up live and are kept as a draft **in that browser only** until you publish.
  Leaving edit mode ("View published site") doesn't delete them: open `?edit` again and
  they're back.
- **Publish** commits `data/papers.json` to GitHub straight from the browser, and the site
  redeploys in about a minute. The first time, it asks for a fine-grained GitHub token
  (only this repository, Contents: Read and write), which stays in that browser. After
  publishing from the web, run `git pull` before you commit locally.
- **Download papers.json** is the offline route: save the file over `data/papers.json`,
  then commit and push.

Dates are `YYYY-MM-DD`, `YYYY-MM` or `YYYY`. `dateKind` says whether the date is a received
(`"received"`, shown as "rec.") or publication date; `published` holds the publication date as
text when the main date is a received one. Other paper fields: `section` (a subheading within
the act, e.g. "2d. The invisible axion"), `role` (what the paper does in the story) and
`unconfirmed` (shows a †). Titles in `[square brackets]` are descriptive placeholders where the
real title isn't known yet. Acts can have a `label` ("Epilogue", "Part 2") in place of "Act n".

Each paper has `"verified": false` until you have checked it (see `notes/verification.md`).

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
