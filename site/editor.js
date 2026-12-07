/* Edit mode. Open the site with ?edit in the URL (index.html?edit).

   Edits are kept as a draft in this browser (localStorage) and shown live. "Publish"
   commits data/papers.json to GitHub through the API (needs a token, kept in this
   browser), and the Pages workflow redeploys. "Download papers.json" is the offline
   route. Without ?edit this file does nothing.

   What can be edited: papers, acts, research questions, highlights (select text in a
   paper's role or note, or an act's summary), and every fixed word on the page
   ("Edit page text"). */
(() => {
  "use strict";

  if (!new URLSearchParams(location.search).has("edit")) return;
  const App = window.AxionApp;
  const KEY = "axion-editor-draft";

  /* ---------- data ---------- */

  const clone = (x) => JSON.parse(JSON.stringify(x));

  function blankPaper() {
    return {
      id: "", act: 0, section: "", date: "", dateKind: "", published: "", title: "", authors: [], journal: "",
      affiliation: "", approach: "", area: "", role: "", note: "", link: "", unconfirmed: false, verified: false,
    };
  }

  // Canonical shape and key order, so the exported file diffs cleanly against the original.
  // Unknown keys are kept (after the known ones); the viewer's computed `t` is dropped.
  function clean(d) {
    return {
      timeline: clone(d.timeline),
      site: clone(d.site || {}),
      ...d,
      acts: d.acts.map((a) => Object.assign({ id: 0, label: "", title: "", years: "", summary: "" }, clone(a))),
      papers: d.papers.map(({ t, ...p }) => Object.assign(blankPaper(), clone(p))),
      questions: (d.questions || []).map((q) => Object.assign({ id: "", tag: "", label: "", title: "", body: "", papers: [] }, clone(q))),
      highlights: (d.highlights || []).map((h) => Object.assign({ id: "", target: "", field: "", quote: "", comment: "", question: "" }, clone(h))),
      images: usedImages(d),
    };
  }
  // Uploaded images live in doc.images and are referenced from question text as ![caption](img:ID).
  // Any image no longer referenced is dropped, so deleting the line deletes the image.
  function usedImages(d) {
    const text = (d.questions || []).map((q) => q.body).join("\n");
    const out = {};
    for (const [id, img] of Object.entries(d.images || {})) if (text.includes(`(img:${id})`)) out[id] = clone(img);
    return out;
  }

  // `base` is what the published data/papers.json says. It starts as the data this page loaded
  // and moves forward when Publish commits a new version (the live site lags ~1 min behind).
  const deployedText = JSON.stringify(clean(window.AXION));
  let base = clean(window.AXION);
  let baseText = deployedText;
  let doc;

  (() => {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* ignore a corrupt draft */ }
    // Published from here, but GitHub Pages hasn't redeployed yet: trust what we published.
    if (saved && saved.pending === deployedText && saved.base) {
      try { base = clean(JSON.parse(saved.base)); baseText = JSON.stringify(base); } catch { /* fall back */ }
    }
    if (saved && saved.doc && saved.base !== baseText && JSON.stringify(saved.doc) !== baseText) {
      // The published file moved on since this draft started (a commit, a new field, or a
      // publish from another browser). Keep only what the draft itself changed and take
      // everything else from the new file, so a stale draft can't wipe newer data.
      let older = null;
      try { older = clean(JSON.parse(saved.base)); } catch { /* very old draft: no base saved */ }
      if (older) saved.doc = rebase(clean(saved.doc), older, base);
      else if (!confirm(
        "You have a saved draft, but data/papers.json has changed since you started it.\n\n" +
        "OK keeps your draft (it replaces the new file when you publish). Cancel discards the draft.")) saved = null;
    }
    doc = saved && saved.doc ? clean(saved.doc) : clone(base);
  })();

  // Three-way merge: `mine` was edited from `older`; `newer` is the current published file.
  // Field by field, a value the draft didn't touch takes the newer value. Items (papers,
  // questions, acts, highlights) are matched by id; ones the draft added or deleted stay so.
  function rebase(mine, older, newer) {
    const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
    const mergeObj = (m, o, n) => {
      if (!o || !n) return m;
      const out = { ...n };
      for (const k of new Set([...Object.keys(m), ...Object.keys(o)])) {
        if (!same(m[k], o[k])) { if (k in m) out[k] = m[k]; else delete out[k]; }
      }
      return out;
    };
    const mergeList = (m, o, n) => {
      const byId = (l) => new Map(l.map((x) => [String(x.id), x]));
      const om = byId(o), nm = byId(n), mm = byId(m);
      const out = m.map((x) => (om.has(String(x.id)) ? (nm.has(String(x.id)) ? mergeObj(x, om.get(String(x.id)), nm.get(String(x.id))) : null) : x));
      // Added in the newer file since the draft started.
      for (const x of n) if (!om.has(String(x.id)) && !mm.has(String(x.id))) out.push(x);
      return out.filter(Boolean);
    };
    const out = mergeObj(mine, older, newer);
    for (const k of ["papers", "questions", "highlights", "acts"]) out[k] = mergeList(mine[k] || [], older[k] || [], newer[k] || []);
    for (const k of ["site", "timeline", "images"]) out[k] = mergeObj(mine[k] || {}, older[k] || {}, newer[k] || {});
    return out;
  }

  function commit(next) {
    doc = clean(next);
    if (JSON.stringify(doc) === baseText && baseText === deployedText) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify({ base: baseText, doc, pending: baseText !== deployedText ? deployedText : undefined }));
    App.setData(clone(doc)); // the viewer adds fields to what it gets, so give it a copy
    renderBar();
  }

  function changeSummary() {
    const parts = [];
    const diff = (label, a, b) => {
      const before = new Map(a.map((x) => [x.id, JSON.stringify(x)]));
      const after = new Map(b.map((x) => [x.id, JSON.stringify(x)]));
      let added = 0, edited = 0, removed = 0;
      for (const [id, s] of after) {
        if (!before.has(id)) added++;
        else if (before.get(id) !== s) edited++;
      }
      for (const id of before.keys()) if (!after.has(id)) removed++;
      const bits = [added && `${added} added`, edited && `${edited} edited`, removed && `${removed} removed`].filter(Boolean);
      if (bits.length) parts.push(`${label} ${bits.join(", ")}`);
    };
    diff("papers:", base.papers, doc.papers);
    diff("questions:", base.questions, doc.questions);
    diff("highlights:", base.highlights, doc.highlights);
    if (JSON.stringify(base.acts) !== JSON.stringify(doc.acts)) parts.push("acts changed");
    if (JSON.stringify(base.site) !== JSON.stringify(doc.site) || JSON.stringify(base.timeline) !== JSON.stringify(doc.timeline)) parts.push("page text or timeline changed");
    return parts;
  }

  const uid = (prefix, list) => {
    const n = 1 + Math.max(0, ...list.map((x) => +(String(x.id).match(/(\d+)$/) || [0, 0])[1]));
    return `${prefix}${n}`;
  };

  /* ---------- small DOM helper ---------- */

  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k === "value") n.value = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    kids.flat().filter((c) => c != null && c !== false).forEach((c) => n.append(c));
    return n;
  };
  const field = (label, input, hint) =>
    el("label", { class: "ed-field" }, el("span", { text: label }), input, hint ? el("small", { text: hint }) : null);

  /* ---------- bottom bar ---------- */

  const status = el("p", { class: "ed-status", "aria-live": "polite" });
  const textToggle = el("button", { type: "button", "aria-pressed": "false", text: "Edit page text", onclick: () => setTextEditing(!textEditing) });
  const bar = el("div", { class: "ed-bar", role: "region", "aria-label": "Edit mode" },
    el("strong", { text: "Edit mode" }),
    status,
    el("div", { class: "ed-actions" },
      el("button", { type: "button", text: "Add paper", onclick: () => openPaper(null) }),
      el("button", { type: "button", text: "Edit acts", onclick: () => openActs() }),
      el("button", { type: "button", text: "Add question", onclick: () => openQuestion(null) }),
      textToggle,
      el("button", { type: "button", text: "All page text", onclick: () => openAllText() }),
      el("button", { type: "button", class: "ed-primary", text: "Publish", onclick: publish }),
      el("button", { type: "button", text: "Download papers.json", onclick: saveFile }),
      el("button", { type: "button", text: "Copy JSON", onclick: copyJson }),
      el("button", { type: "button", text: "Discard draft", onclick: discard }),
      el("a", { href: location.pathname + location.hash, text: "View published site", onclick: (e) => {
        if (changeSummary().length && !confirm(
          "You have unpublished changes. They stay saved in this browser and come back when you open the page with ?edit, " +
          "but the published site won't show them until you press Publish.\n\nLeave edit mode?")) e.preventDefault();
      } }),
      el("button", { type: "button", class: "ed-link", text: "GitHub token…", onclick: () => askToken(false) })));
  document.body.append(bar);
  document.body.classList.add("is-editing");

  function renderBar(message) {
    const parts = changeSummary();
    status.textContent = message || (textEditing
      ? "Click any outlined text to change it. Press Edit page text again when done."
      : parts.length
        ? `Unpublished draft (this browser only): ${parts.join("; ")}. Press Publish to put it on the site.`
        : baseText !== deployedText
          ? "Published. The public site updates in about a minute."
          : "No changes from the published site.");
  }

  const exportText = () => JSON.stringify(clean(doc), null, 2) + "\n";

  async function saveFile() {
    const text = exportText();
    if (window.showSaveFilePicker) {
      // Chrome/Edge: lets you pick data/papers.json directly and overwrite it.
      try {
        const handle = await showSaveFilePicker({
          suggestedName: "papers.json",
          types: [{ description: "JSON", accept: { "application/json": [".json"] } }],
        });
        const w = await handle.createWritable();
        await w.write(text);
        await w.close();
        renderBar(`Saved ${handle.name}. If you overwrote data/papers.json, run scripts/build.py (or just commit and push) to update the site.`);
        return;
      } catch (e) {
        if (e.name === "AbortError") return;
        // Fall through to a plain download.
      }
    }
    const a = el("a", { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: "papers.json" });
    a.click();
    URL.revokeObjectURL(a.href);
    renderBar("Downloaded papers.json. Move it to data/papers.json, then commit and push.");
  }

  /* ---------- publish: commit data/papers.json to GitHub from the browser ---------- */

  // The GitHub Action rebuilds and redeploys the site on every push to main.
  const REPO = "bfzemenu/Axion-History", BRANCH = "main", PATH = "data/papers.json";
  const TOKEN_KEY = "axion-editor-github-token";
  let publishing = false;

  function askToken(thenPublish) {
    const input = el("input", { type: "password", autocomplete: "off", value: localStorage.getItem(TOKEN_KEY) || "", placeholder: "github_pat_…" });
    const link = el("a", { href: "https://github.com/settings/personal-access-tokens/new", target: "_blank", rel: "noopener", text: "Create a fine-grained token" });
    const forget = el("button", { type: "button", class: "ed-danger", text: "Forget token", onclick: () => {
      localStorage.removeItem(TOKEN_KEY); dialog.close(); renderBar("Token removed from this browser.");
    } });
    showDialog("GitHub token", el("div", {},
      el("p", {}, "Publish commits data/papers.json to ", el("code", { text: REPO }), " for you. It needs a token, which is kept only in this browser."),
      el("p", {}, link, ": Repository access → Only select repositories → ", el("code", { text: REPO }),
        "; Permissions → Contents → Read and write. Nothing else."),
      field("Token", input)), {
      extraButtons: localStorage.getItem(TOKEN_KEY) ? [forget] : [],
      onSave: () => {
        const t = input.value.trim();
        if (!t) return "Paste a token first.";
        localStorage.setItem(TOKEN_KEY, t);
        if (thenPublish) setTimeout(publish);
        else renderBar("Token saved in this browser.");
      },
    });
    setTimeout(() => input.focus());
  }

  // UTF-8 safe base64 for the contents API.
  const toBase64 = (text) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(new Blob([text], { type: "application/json" }));
  });

  async function publish() {
    if (publishing) return;
    const parts = changeSummary();
    if (!parts.length) { renderBar("Nothing to publish: no changes from the published site."); return; }
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) { askToken(true); return; }

    const api = (path, opts = {}) => fetch(`https://api.github.com/repos/${REPO}/${path}`, {
      ...opts,
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...opts.headers },
    });
    const fail = async (res, what) => {
      if (res.status === 401) { localStorage.removeItem(TOKEN_KEY); return new Error("GitHub rejected the token (expired or mistyped). Press Publish to enter a new one."); }
      let msg = ""; try { msg = (await res.json()).message || ""; } catch { /* no body */ }
      if (res.status === 403 || res.status === 404) {
        const needs = res.headers.get("x-accepted-github-permissions");
        return new Error(`The token can't ${what} ${REPO} (GitHub ${res.status}${msg ? `: ${msg}` : ""}${needs ? `; needs ${needs}` : ""}). ` +
          "Check that it has this repository selected and Contents: Read and write, then press Publish again.");
      }
      return new Error(`GitHub said ${res.status} while trying to ${what} the file${msg ? `: ${msg}` : ""}.`);
    };

    publishing = true;
    renderBar("Publishing…");
    try {
      const meta = await api(`contents/${PATH}?ref=${BRANCH}`);
      if (!meta.ok) throw await fail(meta, "read");
      const { sha } = await meta.json();
      const raw = await api(`contents/${PATH}?ref=${BRANCH}`, { headers: { Accept: "application/vnd.github.raw+json" } });
      if (!raw.ok) throw await fail(raw, "read");
      let remote = null;
      try { remote = clean(JSON.parse(await raw.text())); } catch { /* unreadable */ }
      if (!remote && !confirm("data/papers.json on GitHub couldn't be read. Replace it with your version?")) { renderBar(); return; }
      if (remote && JSON.stringify(remote) !== baseText) {
        // GitHub has a newer file (a commit, or a publish from another browser): keep its
        // changes and apply only what this draft changed on top.
        const merged = rebase(doc, base, remote);
        base = remote;
        baseText = JSON.stringify(remote);
        commit(merged);
        if (!changeSummary().length) { renderBar("GitHub already has all of these changes. Nothing to publish."); return; }
      }

      const text = exportText();
      const put = await api(`contents/${PATH}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: `Edit via site: ${changeSummary().join("; ")}`, content: await toBase64(text), sha, branch: BRANCH }),
      });
      if (put.status === 409) throw new Error("The file on GitHub changed while publishing. Press Publish again.");
      if (!put.ok) throw await fail(put, "write");

      base = clean(JSON.parse(text));
      baseText = JSON.stringify(base);
      commit(doc);
      renderBar("Published. The public site updates in about a minute (reload it then).");
    } catch (e) {
      renderBar(e instanceof TypeError ? "Couldn't reach GitHub (offline?). Your draft is still saved here." : e.message);
    } finally {
      publishing = false;
    }
  }

  async function copyJson() {
    try {
      await navigator.clipboard.writeText(exportText());
      renderBar("Copied. Paste it over the contents of data/papers.json.");
    } catch {
      renderBar("Couldn't use the clipboard here. Use Download papers.json instead.");
    }
  }

  function discard() {
    if (!changeSummary().length) return;
    if (!confirm("Throw away all draft changes and go back to data/papers.json?")) return;
    commit(clone(base));
  }

  /* ---------- dialog shell ---------- */

  const dialog = el("dialog", { class: "ed-dialog" });
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.replaceChildren());

  function showDialog(title, body, { onSave, extraButtons = [] }) {
    const error = el("p", { class: "ed-error", role: "alert" });
    const form = el("form", { method: "dialog" },
      el("h2", { text: title }),
      body,
      error,
      el("div", { class: "ed-buttons" },
        extraButtons,
        el("span", { class: "ed-spacer" }),
        el("button", { type: "button", text: "Cancel", onclick: () => dialog.close() }),
        el("button", { type: "submit", class: "ed-primary", text: "Save" })));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const problem = onSave();
      if (problem) { error.textContent = problem; return; }
      dialog.close();
    });
    dialog.replaceChildren(form);
    dialog.showModal();
  }

  /* ---------- page text ---------- */

  // Readable names for the "All page text" list, in page order.
  const TEXT_LABELS = {
    title: "Site title", byline: "Byline", copyright: "Copyright line", footer: "Footer note",
    tabTimeline: "Menu: timeline", tabResearch: "Menu: research questions", tabPapers: "Menu: all papers",
    hint: "Timeline hint", earlier: "Earlier button", later: "Later button", showActs: "Act toggles label",
    actWord: "Word before act numbers (\"Act\")",
    panelEmptyTitle: "Panel heading (no act picked)", panelEmptyText: "Panel text (no act picked)",
    noPapers: "Act with no papers", noteLabel: "Label before paper notes",
    researchTitle: "Research page heading", researchIntro: "Research page intro", researchClaim: "Research page claim (callout; blank hides it)", researchEmpty: "No questions yet",
    researchPapers: "Question: papers heading", researchHighlights: "Question: highlights heading",
    searchLabel: "Search label", searchPlaceholder: "Search placeholder",
    colDate: "Column: date", colTitle: "Column: title", colAuthors: "Column: authors", colJournal: "Column: journal",
    colAffiliation: "Column: affiliation", colApproach: "Column: theory / experiment", colArea: "Column: field",
    approachTheory: "Label: theory", approachExperiment: "Label: experiment",
    areaAstro: "Label: astrophysics", areaCosmo: "Label: cosmology", areaParticle: "Label: particle physics", colAct: "Column: act", colLink: "Column: link", linkText: "Link text",
    noMatch: "No search results", countText: "Paper count ({n} and {total} are filled in)",
    draftNote: "Draft note ({n} and {total} are filled in)",
  };
  const LONG = new Set(["hint", "panelEmptyText", "researchIntro", "researchClaim", "footer", "draftNote"]);
  const textInput = (key) => {
    const value = doc.site[key] ?? App.DEFAULT_TEXT[key];
    return LONG.has(key) ? el("textarea", { rows: 2, value }) : el("input", { value });
  };
  function setText(changes) {
    const site = { ...doc.site };
    for (const [k, v] of Object.entries(changes)) {
      if (v === App.DEFAULT_TEXT[k]) delete site[k]; // keep the file small: only overrides are stored
      else site[k] = v;
    }
    commit({ ...doc, site });
  }

  function openText(key) {
    const input = textInput(key);
    showDialog("Edit text", el("div", {},
      field(TEXT_LABELS[key] || key, input, `Default: "${App.DEFAULT_TEXT[key]}"`),
      el("button", { type: "button", class: "ed-link", text: "Reset to default", onclick: () => { input.value = App.DEFAULT_TEXT[key]; } })), {
      onSave() { setText({ [key]: input.value }); return null; },
    });
    input.focus();
    input.select();
  }

  function openAllText() {
    const inputs = Object.fromEntries(Object.keys(App.DEFAULT_TEXT).map((k) => [k, textInput(k)]));
    showDialog("All page text", el("div", {},
      el("p", { class: "ed-note", text: "Every fixed word on the page. Act titles, paper text and questions are edited in their own forms." }),
      el("div", { class: "ed-grid" }, Object.keys(App.DEFAULT_TEXT).map((k) =>
        el("div", { class: LONG.has(k) ? "ed-wide" : "" }, field(TEXT_LABELS[k] || k, inputs[k]))))), {
      onSave() { setText(Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]))); return null; },
    });
  }

  // "Edit page text" mode: clicking any element with data-text edits it instead of acting.
  let textEditing = false;
  function setTextEditing(on) {
    textEditing = on;
    document.body.classList.toggle("is-text-editing", on);
    textToggle.setAttribute("aria-pressed", String(on));
    renderBar();
  }
  document.addEventListener("click", (e) => {
    if (!textEditing || e.target.closest(".ed-bar, .ed-dialog")) return;
    // data-text-edit marks text built from a template ("Act 1", the draft note): editable, but
    // the viewer fills it in itself.
    const t = e.target.closest("[data-text], [data-text-placeholder], [data-text-edit]");
    if (!t) return;
    e.preventDefault();
    e.stopPropagation();
    openText(t.dataset.text || t.dataset.textEdit || t.dataset.textPlaceholder);
  }, true);

  /* ---------- paper form ---------- */

  const inspireLink = (title) => `https://inspirehep.net/literature?q=${encodeURIComponent(`t "${title}"`)}`;
  const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]+/g, "");
  function newId(authors, date) {
    // Same pattern as the existing entries: surname-year-n, with n one past the highest in use.
    const real = authors.filter((n) => n !== "et al.");
    const last = real.length ? real[0].trim().split(/\s+/).pop() : "paper";
    const n = 1 + Math.max(0, ...doc.papers.map((p) => +(p.id.match(/-(\d+)$/) || [0, 0])[1]));
    return `${slug(last) || "paper"}-${date.slice(0, 4)}-${n}`;
  }
  const actName = (a) => `${a.label || `${App.text("actWord")} ${a.id}`}: ${a.title}`;

  function openPaper(id) {
    const existing = doc.papers.find((p) => p.id === id);
    const p = existing ? clone(existing) : { ...blankPaper(), act: doc.acts[0].id };
    const sectionList = `ed-sections-${Date.now()}`;

    const f = {
      act: el("select", {}, doc.acts.map((a) =>
        el("option", { value: a.id, selected: a.id === p.act, text: actName(a) }))),
      section: el("input", { value: p.section, list: sectionList, placeholder: "Blank: no subsection" }),
      date: el("input", { value: p.date, placeholder: "1977-06", required: true, inputmode: "numeric" }),
      dateKind: el("select", {}, [["", "Plain date"], ["received", "Received (rec.)"], ["published", "Published (pub.)"]]
        .map(([v, t]) => el("option", { value: v, selected: v === p.dateKind, text: t }))),
      published: el("input", { value: p.published, placeholder: "Jun 1975" }),
      title: el("input", { value: p.title, required: true }),
      authors: el("textarea", { rows: 3, value: p.authors.join("\n"), required: true }),
      journal: el("input", { value: p.journal, placeholder: "Phys. Rev. Lett. 38, 1440", required: true }),
      affiliation: el("input", { value: p.affiliation }),
      approach: el("select", {}, [["", "—"], ["theory", "Theory"], ["experiment", "Experiment"]]
        .map(([v, t]) => el("option", { value: v, selected: v === p.approach, text: t }))),
      area: el("select", {}, [["", "—"], ["astrophysics", "Astrophysics"], ["cosmology", "Cosmology"], ["particle", "Particle physics"]]
        .map(([v, t]) => el("option", { value: v, selected: v === p.area, text: t }))),
      role: el("textarea", { rows: 2, value: p.role }),
      note: el("textarea", { rows: 2, value: p.note }),
      link: el("input", { value: p.link, type: "url", placeholder: "Blank: search INSPIRE by title" }),
      id: el("input", { value: p.id, placeholder: "Blank: made from first author and year" }),
      unconfirmed: el("input", { type: "checkbox" }),
      verified: el("input", { type: "checkbox" }),
    };
    f.verified.checked = !!p.verified;
    f.unconfirmed.checked = !!p.unconfirmed;
    const qBoxes = doc.questions.map((q, i) => {
      const box = el("input", { type: "checkbox", value: q.id });
      box.checked = !!existing && q.papers.includes(existing.id);
      return el("label", { class: "ed-check" }, box, el("span", { text: `Q${i + 1}: ${q.title}` }));
    });
    const sections = el("datalist", { id: sectionList },
      [...new Set(doc.papers.map((q) => q.section).filter(Boolean))].map((v) => el("option", { value: v })));

    const body = el("div", { class: "ed-grid" },
      field("Act", f.act),
      field("Section", f.section, "Subheading within the act"),
      field("Date", f.date, "YYYY-MM-DD, YYYY-MM, or YYYY"),
      field("Date is", f.dateKind, "Shown as \"rec.\" or \"pub.\""),
      el("div", { class: "ed-wide" }, field("Published", f.published, "Optional publication date, shown after the journal")),
      el("div", { class: "ed-wide" }, field("Title", f.title, "Use [square brackets] for a descriptive title when the real one isn't known")),
      el("div", { class: "ed-wide" }, field("Authors", f.authors, "One per line. Add a line \"et al.\" to shorten long lists.")),
      field("Journal", f.journal),
      field("Affiliation", f.affiliation),
      field("Theory / experiment", f.approach),
      field("Field", f.area),
      el("div", { class: "ed-wide" }, field("Role", f.role, "One line: what the paper actually did")),
      el("div", { class: "ed-wide" }, field("Note", f.note, "Your research notes on it (shown smaller)")),
      el("div", { class: "ed-wide" }, field("Link", f.link)),
      field("ID", f.id, "Used internally; keep it unique"),
      el("div", { class: "ed-checks" },
        el("label", { class: "ed-check" }, f.unconfirmed, el("span", { text: "Unconfirmed (shows †)" })),
        el("label", { class: "ed-check" }, f.verified, el("span", { text: "Checked against INSPIRE" }))),
      qBoxes.length ? el("fieldset", { class: "ed-wide ed-qboxes" }, el("legend", { text: "Research questions" }), qBoxes) : null,
      sections);

    const extraButtons = existing ? [el("button", {
      type: "button", class: "ed-danger", text: "Delete paper",
      onclick: () => {
        if (!confirm(`Delete "${existing.title}"?`)) return;
        commit({
          ...doc,
          papers: doc.papers.filter((q) => q.id !== existing.id),
          questions: doc.questions.map((q) => ({ ...q, papers: q.papers.filter((x) => x !== existing.id) })),
          highlights: doc.highlights.filter((h) => h.target !== `paper:${existing.id}`),
        });
        dialog.close();
      },
    })] : [];

    showDialog(existing ? "Edit paper" : "Add paper", body, {
      extraButtons,
      onSave() {
        const date = f.date.value.trim();
        const authors = f.authors.value.split("\n").map((s) => s.trim()).filter(Boolean);
        const title = f.title.value.trim();
        if (!/^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/.test(date)) return "Date must look like 1977, 1977-06 or 1977-06-20.";
        if (!title) return "Title is required.";
        if (!authors.length) return "Add at least one author.";
        if (!f.journal.value.trim()) return "Journal is required.";
        const pid = f.id.value.trim() || (existing ? existing.id : newId(authors, date));
        if (doc.papers.some((q) => q.id === pid && q !== existing)) return `Another paper already uses the ID "${pid}".`;

        const year = +date.slice(0, 4);
        const out = {
          ...p, id: pid, act: +f.act.value, section: f.section.value.trim(), date,
          dateKind: f.dateKind.value, published: f.published.value.trim(), title, authors,
          journal: f.journal.value.trim(),
          affiliation: f.affiliation.value.trim(),
          approach: f.approach.value,
          area: f.area.value,
          role: f.role.value.trim(),
          note: f.note.value.trim(),
          link: f.link.value.trim() || inspireLink(title),
          unconfirmed: f.unconfirmed.checked,
          verified: f.verified.checked,
        };
        const papers = existing ? doc.papers.map((q) => (q === existing ? out : q)) : [...doc.papers, out];
        const oldId = existing ? existing.id : null;
        const ticked = new Set(qBoxes.map((l) => l.querySelector("input")).filter((b) => b.checked).map((b) => b.value));
        const questions = doc.questions.map((q) => {
          const rest = q.papers.filter((x) => x !== oldId && x !== pid);
          return { ...q, papers: ticked.has(q.id) ? [...rest, pid] : rest };
        });
        const highlights = oldId && oldId !== pid
          ? doc.highlights.map((h) => (h.target === `paper:${oldId}` ? { ...h, target: `paper:${pid}` } : h))
          : doc.highlights;
        commit({ ...doc, papers, questions, highlights });
        if (year < doc.timeline.start || year > doc.timeline.end) {
          renderBar(`Saved, but ${year} is outside the timeline (${Math.ceil(doc.timeline.start)}–${Math.floor(doc.timeline.end)}). Widen it under Edit acts.`);
        }
        App.selectPaper(pid);
        return null;
      },
    });
    (existing ? f.title : f.date).focus();
  }

  /* ---------- research question form ---------- */

  function openQuestion(id) {
    const existing = doc.questions.find((q) => q.id === id);
    const q = existing ? clone(existing) : { id: "", tag: "", label: "", title: "", body: "", papers: [] };
    const idx = existing ? doc.questions.indexOf(existing) : doc.questions.length;
    const f = {
      tag: el("input", { value: q.tag, placeholder: `Q${idx + 1}` }),
      label: el("input", { value: q.label, placeholder: "Optional short name" }),
      title: el("input", { value: q.title, required: true }),
      body: el("textarea", { rows: 12, value: q.body, class: "ed-mono" }),
      file: el("input", { type: "file", accept: "image/*", hidden: true }),
      filter: el("input", { type: "search", placeholder: "Filter papers by author, title or year" }),
    };
    const chosen = new Set(q.papers);
    const list = el("div", { class: "ed-plist" });
    const byDate = [...doc.papers].sort((a, b) => a.date.localeCompare(b.date));
    function drawList() {
      const needle = f.filter.value.trim().toLowerCase();
      list.replaceChildren(...byDate
        .filter((p) => chosen.has(p.id) || !needle || `${p.authors.join(" ")} ${p.title} ${p.date}`.toLowerCase().includes(needle))
        .map((p) => {
          const box = el("input", { type: "checkbox", onchange: (e) => { e.target.checked ? chosen.add(p.id) : chosen.delete(p.id); } });
          box.checked = chosen.has(p.id);
          return el("label", { class: "ed-check" }, box, el("span", { text: `${p.date.slice(0, 4)} ${p.authors[0]}: ${p.title}` }));
        }));
    }
    f.filter.addEventListener("input", drawList);
    drawList();

    // Images: pick a file or paste one into the text box. Each is stored (shrunk if large) in
    // doc.images when the question is saved, and a ![caption](img:ID) line is put at the cursor.
    const pendingImages = {};
    const allIds = () => [...Object.keys(doc.images), ...Object.keys(pendingImages)].map((id) => ({ id }));
    async function addImage(file) {
      if (!file || !file.type.startsWith("image/")) return;
      imgStatus.textContent = "Adding image…";
      try {
        const src = await prepareImage(file);
        const id = uid("img", allIds());
        pendingImages[id] = { name: file.name || "pasted image", src };
        const caption = (file.name || "").replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ");
        insertAtCursor(f.body, `\n\n![${caption || "Caption"}](img:${id})\n\n`);
        imgStatus.textContent = `Added (${Math.round(src.length * 0.75 / 1024)} KB). Edit the caption between [ and ].`;
      } catch (err) {
        imgStatus.textContent = `Couldn't add that image (${err.message}).`;
      }
    }
    f.file.addEventListener("change", () => { addImage(f.file.files[0]); f.file.value = ""; });
    f.body.addEventListener("paste", (e) => {
      const item = [...(e.clipboardData?.items || [])].find((it) => it.type.startsWith("image/"));
      if (item) { e.preventDefault(); addImage(item.getAsFile()); }
    });
    f.body.addEventListener("dragover", (e) => e.preventDefault());
    f.body.addEventListener("drop", (e) => {
      const file = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith("image/"));
      if (file) { e.preventDefault(); addImage(file); }
    });
    const imgStatus = el("small", { class: "ed-imgstatus" });
    const imgRow = el("div", { class: "ed-row-buttons" },
      el("button", { type: "button", text: "Insert image…", onclick: () => f.file.click() }),
      imgStatus, f.file);

    const move = (step) => {
      const qs = [...doc.questions];
      const j = idx + step;
      [qs[idx], qs[j]] = [qs[j], qs[idx]];
      commit({ ...doc, questions: qs });
      dialog.close();
      openQuestion(existing.id);
    };
    const extraButtons = existing ? [
      el("button", {
        type: "button", class: "ed-danger", text: "Delete question",
        onclick: () => {
          if (!confirm(`Delete "${existing.title}"? Its highlights stay, unlinked.`)) return;
          commit({
            ...doc,
            questions: doc.questions.filter((x) => x.id !== existing.id),
            highlights: doc.highlights.map((h) => (h.question === existing.id ? { ...h, question: "" } : h)),
          });
          dialog.close();
        },
      }),
      el("button", { type: "button", text: "Move up", disabled: idx === 0, onclick: () => move(-1) }),
      el("button", { type: "button", text: "Move down", disabled: idx === doc.questions.length - 1, onclick: () => move(1) }),
    ] : [];

    showDialog(existing ? `Edit ${q.tag || `Q${idx + 1}`}` : "Add research question", el("div", { class: "ed-grid" },
      field("Tag", f.tag, "Shown on the card and on linked papers, e.g. \"Part I\". Blank: Q1, Q2…"),
      field("Label", f.label, "e.g. \"From making to receiving\""),
      el("div", { class: "ed-wide" }, field("Question", f.title)),
      el("div", { class: "ed-wide" }, field("Description", f.body,
        "Blank line: new paragraph. \"- \" starts a bullet. **bold**, *italic*, [link](https://…). Paste, drop or insert an image.")),
      el("div", { class: "ed-wide" }, imgRow),
      el("div", { class: "ed-wide" }, field("Papers", f.filter, `${chosen.size} linked. Ticked papers stay listed while you filter.`)),
      el("div", { class: "ed-wide" }, list)), {
      extraButtons,
      onSave() {
        const title = f.title.value.trim();
        if (!title) return "Write the question.";
        const out = {
          ...q, id: q.id || uid("q", doc.questions), tag: f.tag.value.trim(), label: f.label.value.trim(),
          title, body: f.body.value.trim(), papers: [...chosen],
        };
        const questions = existing ? doc.questions.map((x) => (x === existing ? out : x)) : [...doc.questions, out];
        commit({ ...doc, questions, images: { ...doc.images, ...pendingImages } });
        App.showQuestion(out.id);
        return null;
      },
    });
    f.title.focus();
  }

  function insertAtCursor(ta, text) {
    const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
    ta.value = ta.value.slice(0, a) + text + ta.value.slice(b);
    ta.selectionStart = ta.selectionEnd = a + text.length;
    ta.focus();
  }

  // Read an image file as a data URL, shrinking anything wider than 1600 px or bigger than
  // ~600 KB so papers.json stays a reasonable size. Graphs stay PNG (sharp lines); photos
  // that are still too big fall back to JPEG.
  const MAX_W = 1600, MAX_BYTES = 600 * 1024;
  async function prepareImage(file) {
    const original = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(new Error("could not read the file"));
      r.readAsDataURL(file);
    });
    if (file.type === "image/svg+xml") throw new Error("SVG isn't supported; export a PNG");
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("not a readable image"));
      i.src = original;
    });
    if (img.naturalWidth <= MAX_W && file.size <= MAX_BYTES) return original;
    const scale = Math.min(1, MAX_W / img.naturalWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const png = canvas.toDataURL("image/png");
    return png.length * 0.75 <= MAX_BYTES ? png : canvas.toDataURL("image/jpeg", 0.88);
  }

  /* ---------- highlights (select text, comment) ---------- */

  const hlButton = el("button", { type: "button", class: "hl-add", text: "Highlight & comment", hidden: true });
  document.body.append(hlButton);
  let pending = null; // { target, field, quote }

  // Map a DOM selection to the text field it sits in, if it sits wholly inside one.
  function selectionTarget() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    const host = (n) => (n.nodeType === 1 ? n : n.parentElement)?.closest("[data-target][data-field]");
    const a = host(range.startContainer), b = host(range.endContainer);
    if (!a || a !== b) return null;
    const quote = String(sel).replace(/\s+/g, " ").trim();
    if (quote.length < 2) return null;
    return { target: a.dataset.target, field: a.dataset.field, quote, rect: range.getBoundingClientRect() };
  }
  document.addEventListener("selectionchange", () => {
    if (textEditing) return;
    const t = selectionTarget();
    if (!t) { hlButton.hidden = true; return; }
    pending = t;
    hlButton.hidden = false;
    hlButton.style.left = `${window.scrollX + t.rect.left}px`;
    hlButton.style.top = `${window.scrollY + t.rect.top - hlButton.offsetHeight - 6}px`;
  });
  hlButton.addEventListener("mousedown", (e) => e.preventDefault()); // keep the selection
  hlButton.addEventListener("click", () => {
    hlButton.hidden = true;
    if (pending) openHighlight(null, pending);
  });

  function openHighlight(id, fresh) {
    const existing = doc.highlights.find((h) => h.id === id);
    const h = existing ? clone(existing) : { id: "", target: fresh.target, field: fresh.field, quote: fresh.quote, comment: "", question: "" };
    const f = {
      comment: el("textarea", { rows: 4, value: h.comment }),
      question: el("select", {},
        el("option", { value: "", text: "None" }),
        doc.questions.map((q, i) => el("option", { value: q.id, selected: q.id === h.question, text: `Q${i + 1}: ${q.title}` })),
        el("option", { value: "__new", text: "New question…" })),
      newQ: el("input", { placeholder: "Write the new question" }),
      link: el("input", { type: "checkbox" }),
    };
    f.link.checked = true;
    const newWrap = el("div", { class: "ed-wide", hidden: true }, field("New question", f.newQ));
    f.question.addEventListener("change", () => { newWrap.hidden = f.question.value !== "__new"; if (!newWrap.hidden) f.newQ.focus(); });
    const isPaper = h.target.startsWith("paper:");

    const extraButtons = existing ? [el("button", {
      type: "button", class: "ed-danger", text: "Delete highlight",
      onclick: () => { commit({ ...doc, highlights: doc.highlights.filter((x) => x.id !== existing.id) }); dialog.close(); },
    })] : [];

    showDialog(existing ? "Edit comment" : "Highlight & comment", el("div", { class: "ed-grid" },
      el("blockquote", { class: "ed-wide ed-quote", text: h.quote }),
      el("div", { class: "ed-wide" }, field("Comment", f.comment)),
      el("div", { class: "ed-wide" }, field("Research question", f.question)),
      newWrap,
      isPaper ? el("label", { class: "ed-check ed-wide" }, f.link, el("span", { text: "Also list this paper under the question" })) : null), {
      extraButtons,
      onSave() {
        let questions = doc.questions;
        let qid = f.question.value;
        if (qid === "__new") {
          const title = f.newQ.value.trim();
          if (!title) return "Write the new question, or pick another option.";
          qid = uid("q", questions);
          questions = [...questions, { id: qid, title, body: "", papers: [] }];
        }
        if (qid && isPaper && f.link.checked) {
          const pid = h.target.slice(6);
          questions = questions.map((q) => (q.id === qid && !q.papers.includes(pid) ? { ...q, papers: [...q.papers, pid] } : q));
        }
        const out = { ...h, id: h.id || uid("h", doc.highlights), comment: f.comment.value.trim(), question: qid };
        const highlights = existing ? doc.highlights.map((x) => (x === existing ? out : x)) : [...doc.highlights, out];
        commit({ ...doc, questions, highlights });
        window.getSelection().removeAllRanges();
        return null;
      },
    });
    f.comment.focus();
  }

  /* ---------- acts form ---------- */

  function openActs(focusId) {
    let key = 0;
    // Working copy. `orig` is the act's id before this edit; new acts have none.
    const rows = doc.acts.map((a) => ({ k: key++, orig: a.id, a: clone(a), removed: false, into: null }));
    const count = (r) => (r.orig == null ? 0 : doc.papers.filter((p) => p.act === r.orig).length);
    const list = el("div", { class: "ed-acts" });
    const tl = {
      start: el("input", { type: "number", step: "0.5", value: doc.timeline.start }),
      end: el("input", { type: "number", step: "0.5", value: doc.timeline.end }),
    };

    function draw() {
      const kept = rows.filter((r) => !r.removed);
      list.replaceChildren(...rows.map((r, i) => {
        if (r.removed) {
          const target = el("select", {
            onchange: (e) => { r.into = +e.target.value; },
          }, kept.map((t) => el("option", {
            value: t.k, selected: t.k === r.into, text: `${kept.indexOf(t) + 1}. ${t.a.title || "(untitled)"}`,
          })));
          if (!kept.some((t) => t.k === r.into) && kept.length) r.into = kept[0].k;
          return el("div", { class: "ed-act is-removed" },
            el("p", {}, el("s", { text: r.a.title || "(untitled)" }), " will be removed."),
            count(r) ? field(`Move its ${count(r)} paper${count(r) === 1 ? "" : "s"} to`, target) : null,
            el("button", { type: "button", text: "Undo", onclick: () => { r.removed = false; draw(); } }));
        }
        const n = kept.indexOf(r) + 1;
        const bind = (prop, input) => { input.addEventListener("input", () => { r.a[prop] = input.value; }); return input; };
        return el("fieldset", { class: "ed-act", "data-k": r.k },
          el("legend", { text: `Act ${n}${r.orig == null ? " (new)" : ""}` }),
          el("div", { class: "ed-grid" },
            field("Label", bind("label", el("input", { value: r.a.label, placeholder: `${App.text("actWord")} ${n}` })), "Blank: the act word plus its number"),
            field("Title", bind("title", el("input", { value: r.a.title, required: true }))),
            field("Years", bind("years", el("input", { value: r.a.years, placeholder: "1977–78" }))),
            el("div", { class: "ed-wide" }, field("Summary", bind("summary", el("textarea", { rows: 2, value: r.a.summary }))))),
          el("div", { class: "ed-row-buttons" },
            el("span", { class: "ed-count", text: `${count(r)} paper${count(r) === 1 ? "" : "s"}` }),
            el("button", { type: "button", text: "Move up", disabled: i === 0, onclick: () => { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); } }),
            el("button", { type: "button", text: "Move down", disabled: i === rows.length - 1, onclick: () => { [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; draw(); } }),
            el("button", { type: "button", class: "ed-danger", text: "Remove", onclick: () => { r.removed = true; draw(); } })));
      }));
    }
    draw();

    const body = el("div", {},
      el("p", { class: "ed-note", text: "Acts are numbered in the order shown. To merge two acts, remove one and move its papers into the other." }),
      list,
      el("button", {
        type: "button", text: "Add act",
        onclick: () => { rows.push({ k: key++, orig: null, a: { id: 0, label: "", title: "", years: "", summary: "" }, removed: false, into: null }); draw(); list.lastChild.querySelector("input").focus(); },
      }),
      el("h3", { text: "Timeline range" }),
      el("div", { class: "ed-grid" }, field("Start year", tl.start), field("End year", tl.end)));

    showDialog("Edit acts", body, {
      onSave() {
        const kept = rows.filter((r) => !r.removed);
        if (!kept.length) return "Keep at least one act.";
        const blank = kept.find((r) => !r.a.title.trim());
        if (blank) return `Act ${kept.indexOf(blank) + 1} needs a title.`;
        const start = +tl.start.value, end = +tl.end.value;
        if (!(start < end)) return "The timeline must start before it ends.";

        const newIdOf = new Map(kept.map((r, i) => [r.k, i + 1]));
        const byOrig = new Map();
        for (const r of rows) {
          if (r.orig == null) continue;
          byOrig.set(r.orig, r.removed ? newIdOf.get(r.into) ?? 1 : newIdOf.get(r.k));
        }
        const acts = kept.map((r, i) => ({ ...r.a, id: i + 1, label: (r.a.label || "").trim(), title: r.a.title.trim(), years: r.a.years.trim(), summary: r.a.summary.trim() }));
        const papers = doc.papers.map((p) => ({ ...p, act: byOrig.get(p.act) ?? 1 }));
        // Highlights on an act's summary follow the act; on a removed act they are dropped.
        const removedOrig = new Set(rows.filter((r) => r.removed && r.orig != null).map((r) => r.orig));
        const highlights = doc.highlights.flatMap((h) => {
          const m = h.target.match(/^act:(\d+)$/);
          if (!m) return [h];
          return removedOrig.has(+m[1]) ? [] : [{ ...h, target: `act:${byOrig.get(+m[1])}` }];
        });
        commit({ ...doc, timeline: { ...doc.timeline, start, end }, acts, papers, highlights });
        return null;
      },
    });
    const target = focusId != null && list.querySelector(`[data-k="${rows.findIndex((r) => r.orig === focusId)}"] input`);
    (target || list.querySelector("input")).focus();
  }

  /* ---------- wire up ---------- */

  document.addEventListener("click", (e) => {
    const b = e.target.closest(".edit-btn");
    if (!b || textEditing) return;
    e.stopPropagation();
    const kind = b.dataset.edit;
    if (kind === "paper") openPaper(b.dataset.id);
    else if (kind === "act") openActs(+b.dataset.id);
    else if (kind === "question") openQuestion(b.dataset.id || null);
    else if (kind === "highlight") { document.getElementById("hl-pop").hidden = true; openHighlight(b.dataset.id); }
  });

  App.setEditing(true);
  App.setData(clone(doc));
  renderBar();
})();
