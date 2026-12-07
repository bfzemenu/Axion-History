/* Edit mode. Open the site with ?edit in the URL (index.html?edit).

   Edits are kept as a draft in this browser (localStorage) and shown live. Nothing is
   written to the repo: use "Save papers.json" and put the file at data/papers.json,
   then commit. Without ?edit this file does nothing. */
(() => {
  "use strict";

  if (!new URLSearchParams(location.search).has("edit")) return;
  const App = window.AxionApp;
  const KEY = "axion-editor-draft";

  /* ---------- data ---------- */

  const clone = (x) => JSON.parse(JSON.stringify(x));

  // Canonical shape and key order, so the exported file diffs cleanly against the original.
  // Unknown keys are kept (after the known ones); the viewer's computed `t` is dropped.
  function clean(d) {
    return {
      ...d,
      timeline: clone(d.timeline),
      acts: d.acts.map((a) => Object.assign({ id: 0, label: "", title: "", years: "", summary: "" }, clone(a))),
      papers: d.papers.map(({ t, ...p }) => Object.assign(blankPaper(), clone(p))),
    };
  }

  function blankPaper() {
    return {
      id: "", act: 0, section: "", date: "", dateKind: "", published: "", title: "", authors: [], journal: "",
      affiliation: "", role: "", link: "", unconfirmed: false, verified: false,
    };
  }

  const base = clean(window.AXION); // what data/papers.json currently says
  const baseText = JSON.stringify(base);
  let doc;

  (() => {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* ignore a corrupt draft */ }
    if (saved && saved.doc && saved.base !== baseText && JSON.stringify(saved.doc) !== baseText) {
      const keep = confirm(
        "You have a saved draft, but data/papers.json has changed since you started it.\n\n" +
        "OK keeps your draft (it replaces the new file when you save). Cancel discards the draft.");
      if (!keep) saved = null;
    }
    doc = saved && saved.doc ? clean(saved.doc) : clone(base);
  })();

  function commit(next) {
    doc = clean(next);
    if (JSON.stringify(doc) === baseText) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify({ base: baseText, doc }));
    App.setData(clone(doc)); // the viewer adds fields to what it gets, so give it a copy
    renderBar();
  }

  function changeSummary() {
    const before = new Map(base.papers.map((p) => [p.id, JSON.stringify(p)]));
    const after = new Map(doc.papers.map((p) => [p.id, JSON.stringify(p)]));
    let added = 0, edited = 0, removed = 0;
    for (const [id, s] of after) {
      if (!before.has(id)) added++;
      else if (before.get(id) !== s) edited++;
    }
    for (const id of before.keys()) if (!after.has(id)) removed++;
    const parts = [];
    if (added) parts.push(`${added} added`);
    if (edited) parts.push(`${edited} edited`);
    if (removed) parts.push(`${removed} removed`);
    if (JSON.stringify(base.acts) !== JSON.stringify(doc.acts)) parts.push("acts changed");
    return parts;
  }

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
  const bar = el("div", { class: "ed-bar", role: "region", "aria-label": "Edit mode" },
    el("strong", { text: "Edit mode" }),
    status,
    el("div", { class: "ed-actions" },
      el("button", { type: "button", text: "Add paper", onclick: () => openPaper(null) }),
      el("button", { type: "button", text: "Edit acts", onclick: () => openActs() }),
      el("button", { type: "button", class: "ed-primary", text: "Save papers.json", onclick: saveFile }),
      el("button", { type: "button", text: "Copy JSON", onclick: copyJson }),
      el("button", { type: "button", text: "Discard draft", onclick: discard }),
      el("a", { href: location.pathname + location.hash, text: "Exit" })));
  document.body.append(bar);
  document.body.classList.add("is-editing");

  function renderBar(message) {
    const parts = changeSummary();
    status.textContent = message || (parts.length
      ? `Draft (this browser only): ${parts.join(", ")}. Save papers.json to publish.`
      : "No changes from data/papers.json.");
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

  async function copyJson() {
    try {
      await navigator.clipboard.writeText(exportText());
      renderBar("Copied. Paste it over the contents of data/papers.json.");
    } catch {
      renderBar("Couldn't use the clipboard here. Use Save papers.json instead.");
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

  function openPaper(id) {
    const existing = doc.papers.find((p) => p.id === id);
    const p = existing ? clone(existing) : { ...blankPaper(), act: doc.acts[0].id };
    const sectionList = `ed-sections-${Date.now()}`;

    const f = {
      act: el("select", {}, doc.acts.map((a) =>
        el("option", { value: a.id, selected: a.id === p.act, text: `${a.label || `Act ${a.id}`}: ${a.title}` }))),
      section: el("input", { value: p.section, list: sectionList, placeholder: "Blank: no subsection" }),
      date: el("input", { value: p.date, placeholder: "1977-06", required: true, inputmode: "numeric" }),
      dateKind: el("select", {}, [["", "Plain date"], ["received", "Received (rec.)"], ["published", "Published (pub.)"]]
        .map(([v, t]) => el("option", { value: v, selected: v === p.dateKind, text: t }))),
      published: el("input", { value: p.published, placeholder: "Jun 1975" }),
      role: el("textarea", { rows: 3, value: p.role }),
      unconfirmed: el("input", { type: "checkbox" }),
      title: el("input", { value: p.title, required: true }),
      authors: el("textarea", { rows: 4, value: p.authors.join("\n"), required: true }),
      journal: el("input", { value: p.journal, placeholder: "Phys. Rev. Lett. 38, 1440", required: true }),
      affiliation: el("input", { value: p.affiliation }),
      link: el("input", { value: p.link, type: "url", placeholder: "Blank: search INSPIRE by title" }),
      id: el("input", { value: p.id, placeholder: "Blank: made from first author and year" }),
      verified: el("input", { type: "checkbox" }),
    };
    f.verified.checked = !!p.verified;
    f.unconfirmed.checked = !!p.unconfirmed;
    const sections = el("datalist", { id: sectionList },
      [...new Set(doc.papers.map((q) => q.section).filter(Boolean))].map((v) => el("option", { value: v })));

    const body = el("div", { class: "ed-grid" },
      field("Act", f.act),
      field("Section", f.section, "Subheading within the act, e.g. \"2d. The invisible axion\""),
      field("Date", f.date, "YYYY-MM-DD, YYYY-MM, or YYYY"),
      field("Date is", f.dateKind),
      field("Published", f.published, "Optional, shown after the journal"),
      el("div", { class: "ed-wide" }, field("Title", f.title, "Use [square brackets] for a descriptive title when the real one isn't known")),
      el("div", { class: "ed-wide" }, field("Authors", f.authors, "One per line. Add a line \"et al.\" to shorten long lists.")),
      field("Journal", f.journal),
      field("Affiliation", f.affiliation),
      el("div", { class: "ed-wide" }, field("Role", f.role, "What the paper does in the story")),
      el("div", { class: "ed-wide" }, field("Link", f.link)),
      field("ID", f.id, "Used internally; keep it unique"),
      el("label", { class: "ed-check" }, f.unconfirmed, el("span", { text: "Unconfirmed (shows †)" })),
      el("label", { class: "ed-check" }, f.verified, el("span", { text: "Checked against INSPIRE" })),
      sections);

    const extraButtons = existing ? [el("button", {
      type: "button", class: "ed-danger", text: "Delete paper",
      onclick: () => {
        if (!confirm(`Delete "${existing.title}"?`)) return;
        commit({ ...doc, papers: doc.papers.filter((q) => q.id !== existing.id) });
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
          role: f.role.value.trim(),
          unconfirmed: f.unconfirmed.checked,
          link: f.link.value.trim() || inspireLink(title),
          verified: f.verified.checked,
        };
        const papers = existing ? doc.papers.map((q) => (q === existing ? out : q)) : [...doc.papers, out];
        commit({ ...doc, papers });
        if (year < doc.timeline.start || year > doc.timeline.end) {
          renderBar(`Saved, but ${year} is outside the timeline (${Math.ceil(doc.timeline.start)}–${Math.floor(doc.timeline.end)}). Widen it under Edit acts.`);
        }
        App.selectPaper(pid);
        return null;
      },
    });
    (existing ? f.title : f.date).focus();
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
            value: t.k, selected: t.k === r.into, text: `Act ${kept.indexOf(t) + 1}: ${t.a.title || "(untitled)"}`,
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
            field("Label", bind("label", el("input", { value: r.a.label, placeholder: `Act ${n}` }))),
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
        commit({ ...doc, timeline: { ...doc.timeline, start, end }, acts, papers });
        return null;
      },
    });
    const target = focusId != null && list.querySelector(`[data-k="${rows.findIndex((r) => r.orig === focusId)}"] input`);
    (target || list.querySelector("input")).focus();
  }

  /* ---------- wire up ---------- */

  document.addEventListener("click", (e) => {
    const b = e.target.closest(".edit-btn");
    if (!b) return;
    e.stopPropagation();
    if (b.dataset.edit === "paper") openPaper(b.dataset.id);
    else openActs(+b.dataset.id);
  });

  App.setEditing(true);
  App.setData(clone(doc));
  renderBar();
})();
