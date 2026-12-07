(() => {
  "use strict";

  // Data is swappable at runtime (edit mode replaces it), so these are reassigned by loadData().
  let T, acts, papers, actById, paperById, site, questions, highlights, images;
  let editing = false;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- page text ----------
     Every fixed word on the page comes from here, overridden by the "site" object in
     data/papers.json. Edit mode changes the "site" object. */
  const DEFAULT_TEXT = {
    title: "Axion Phystory",
    byline: "By Barkotel Zemenu",
    copyright: "© 2026 Barkotel Zemenu. All rights reserved.",
    footer: "Source data lives in data/papers.json. Links search INSPIRE.",
    tabTimeline: "Timeline",
    tabResearch: "Research questions",
    tabPapers: "All papers",
    hint: "Scroll sideways to move through time. Click an act to list its papers.",
    earlier: "Earlier",
    later: "Later",
    showActs: "Show",
    actWord: "Act",
    panelEmptyTitle: "Pick an act",
    panelEmptyText: "Select an act on the timeline to read what happens in it and see its papers.",
    noPapers: "No papers in this act yet.",
    noteLabel: "Note",
    researchTitle: "Potential research questions",
    researchIntro: "Questions this project is chasing, with the papers and passages that bear on them.",
    researchEmpty: "No research questions yet.",
    researchClaim: "",
    researchPapers: "Papers",
    researchHighlights: "Highlighted passages",
    searchLabel: "Search",
    searchPlaceholder: "Title, author, journal, role",
    colDate: "Date",
    colTitle: "Title",
    colAuthors: "Authors",
    colJournal: "Journal",
    colAffiliation: "Affiliation",
    colApproach: "Theory / experiment",
    colArea: "Field",
    approachTheory: "Theory",
    approachExperiment: "Experiment",
    areaAstro: "Astrophysics",
    areaCosmo: "Cosmology",
    areaParticle: "Particle physics",
    colAct: "Act",
    colLink: "Link",
    linkText: "INSPIRE",
    noMatch: "No papers match. Clear the search or the act filters.",
    countText: "{n} of {total} papers",
    draftNote: "Draft: {n} of {total} entries are still being checked against INSPIRE.",
  };
  const txt = (key, vars = {}) =>
    String(site[key] ?? DEFAULT_TEXT[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

  function applyStaticText() {
    document.querySelectorAll("[data-text]").forEach((n) => { n.textContent = txt(n.dataset.text); });
    document.querySelectorAll("[data-text-placeholder]").forEach((n) => { n.placeholder = txt(n.dataset.textPlaceholder); });
    document.title = txt("title");
  }

  /* ---------- helpers ---------- */

  // "1977-06" -> 1977.4167, "1980" -> 1980.5 (year-only entries sit mid-year).
  // "1977-11-21" adds the day within the month.
  const toYear = (s) => {
    const [y, m, d] = s.split("-");
    if (!m) return +y + 0.5;
    return +y + (+m - 1) / 12 + (d ? (+d - 1) / 365 : 0);
  };
  const dateLabel = (s) => {
    const [y, m, d] = s.split("-");
    if (!m) return y;
    return d ? `${+d} ${MONTHS[+m - 1]} ${y}` : `${MONTHS[+m - 1]} ${y}`;
  };
  // "rec. Mar 1975" when the date is a received date; published dates and plain dates get no prefix.
  const KIND = { received: "rec.", published: "pub." };
  const datePrefixed = (p) => (KIND[p.dateKind] ? `${KIND[p.dateKind]} ${dateLabel(p.date)}` : dateLabel(p.date));
  const actLabel = (a) => a.label || `${txt("actWord")} ${a.id}`;
  const DAGGER_TIP = "Not confirmed in the search so far";
  const surname = (name) => {
    const parts = name.trim().split(/\s+/);
    let i = parts.length - 1;
    while (i > 0 && /^('t|van|von|de|der|den|di|du)$/i.test(parts[i - 1])) i--;
    return parts.slice(i).join(" ");
  };
  const firstAuthor = (p) => p.authors[0];
  const authorLine = (p) => p.authors.join(", ");
  const tagText = (p) => {
    const real = p.authors.filter((n) => n !== "et al.");
    const many = p.authors.includes("et al.") || real.length > 2;
    const who = many ? `${surname(real[0])} et al.` : real.map(surname).join(" & ");
    return `${who} ${p.date.slice(0, 4)}`;
  };
  const questionNo = (q) => questions.indexOf(q) + 1;
  // Short name for a question: its tag ("Part I") if it has one, else Q1, Q2...
  const qName = (q) => q.tag || `Q${questionNo(q)}`;
  const questionsFor = (paperId) => questions.filter((q) => (q.papers || []).includes(paperId));

  function loadData(doc) {
    ({ timeline: T, acts, papers } = doc);
    site = doc.site || {};
    questions = doc.questions || [];
    highlights = doc.highlights || [];
    images = doc.images || {};
    actById = Object.fromEntries(acts.map((a) => [a.id, a]));
    paperById = Object.fromEntries(papers.map((p) => [p.id, p]));
    papers.forEach((p) => { p.t = toYear(p.date); });
    // Year-only entries would all sit on the same mid-year point and stack into a tall pile.
    // The month is unknown anyway, so spread them evenly across their year (per act, in data order).
    const yearOnly = new Map();
    papers.filter((p) => p.date.length === 4).forEach((p) => {
      const k = `${p.act}|${p.date}`;
      yearOnly.set(k, [...(yearOnly.get(k) || []), p]);
    });
    for (const group of yearOnly.values()) {
      group.forEach((p, i) => { p.t = +p.date + 0.08 + (0.84 * (i + 0.5)) / group.length; });
    }
  }
  loadData(window.AXION);

  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else n.setAttribute(k, v === true ? "" : v);
    }
    kids.flat().filter((c) => c != null && c !== false).forEach((c) => n.append(c));
    return n;
  };

  /* ---------- highlights ----------
     A highlight is a quoted passage of a paper's or act's text with a comment, optionally
     tied to a research question: { id, target: "paper:<id>" | "act:<id>", field, quote, comment, question }.
     The quote is matched by text, so it survives edits elsewhere in the field. */
  function richText(text, target, field) {
    const ranges = [];
    for (const h of highlights) {
      if (h.target !== target || h.field !== field || !h.quote) continue;
      const i = text.indexOf(h.quote);
      if (i >= 0) ranges.push({ i, j: i + h.quote.length, h });
    }
    ranges.sort((a, b) => a.i - b.i);
    const out = [];
    let at = 0;
    for (const r of ranges) {
      if (r.i < at) continue; // overlapping highlight: the earlier one wins
      if (r.i > at) out.push(text.slice(at, r.i));
      const q = questions.find((x) => x.id === r.h.question);
      out.push(el("mark", {
        class: "hl", tabindex: "0", "data-hl": r.h.id,
        title: [q ? `${qName(q)}: ${q.title}` : "", r.h.comment].filter(Boolean).join("\n"),
      }, text.slice(r.i, r.j)));
      at = r.j;
    }
    if (at < text.length) out.push(text.slice(at));
    return out;
  }
  // Text a highlight can be made on: editor.js looks for data-target / data-field.
  const hlText = (tag, cls, text, target, field) =>
    el(tag, { class: cls, "data-target": target, "data-field": field }, richText(text, target, field));

  const pop = document.getElementById("hl-pop");
  function openPop(mark) {
    const h = highlights.find((x) => x.id === mark.dataset.hl);
    if (!h) return;
    const q = questions.find((x) => x.id === h.question);
    pop.replaceChildren(...[
      el("blockquote", { text: h.quote }),
      h.comment ? el("p", { class: "hl-comment", text: h.comment }) : null,
      q ? el("button", { type: "button", class: "hl-q", "data-goto-q": q.id, text: `${qName(q)}: ${q.title}` }) : null,
      editing ? el("div", { class: "hl-actions" },
        el("button", { type: "button", class: "edit-btn", "data-edit": "highlight", "data-id": h.id, text: "Edit comment" })) : null].filter(Boolean));
    const r = mark.getBoundingClientRect();
    pop.hidden = false;
    const w = pop.offsetWidth;
    pop.style.left = `${Math.max(8, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - w - 8))}px`;
    pop.style.top = `${window.scrollY + r.bottom + 6}px`;
  }
  const closePop = () => { pop.hidden = true; };
  document.addEventListener("click", (e) => {
    const mark = e.target.closest("mark.hl");
    if (mark && !document.body.classList.contains("is-text-editing")) { openPop(mark); e.stopPropagation(); return; }
    const goto = e.target.closest("[data-goto-q]");
    if (goto) { closePop(); showQuestion(goto.dataset.gotoQ); return; }
    if (!e.target.closest("#hl-pop")) closePop();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closePop();
    if (e.key === "Enter" && e.target.matches("mark.hl")) openPop(e.target);
  });

  // Piecewise time axis: long empty stretches are compressed and drawn as hatched breaks.
  const LEFT_PAD = 220;
  const RIGHT_PAD = 180;
  const toX = (t) => {
    let x = (t - T.start) * T.pxPerYear;
    for (const g of T.gaps) {
      const overlap = Math.max(0, Math.min(t, g.to) - g.from);
      x -= overlap * T.pxPerYear * (1 - g.factor);
    }
    return LEFT_PAD + x;
  };
  let chartWidth = 0;

  // Which acts are hidden on the timeline. A viewing preference, kept in this browser only.
  const HIDDEN_KEY = "axion-hidden-acts";
  const hidden = new Set((() => { try { return JSON.parse(localStorage.getItem(HIDDEN_KEY)) || []; } catch { return []; } })());
  const saveHidden = () => localStorage.setItem(HIDDEN_KEY, JSON.stringify([...hidden]));
  const visibleActs = () => acts.filter((a) => !hidden.has(a.id));

  const state = { act: null, paper: null };

  /* ---------- timeline ---------- */

  const chart = document.getElementById("chart");
  const panel = document.getElementById("panel");
  const inner = el("div", { class: "chart-inner" });
  chart.append(inner);

  function buildRuler() {
    const ruler = el("div", { class: "ruler" });
    const inGap = (y) => T.gaps.some((g) => y > g.from && y < g.to);
    for (let y = Math.ceil(T.start); y <= T.end; y++) {
      const major = y % 5 === 0;
      ruler.append(el("span", { class: `tick${major ? " major" : ""}`, style: `left:${toX(y)}px` }));
      // Every year gets a label when years are wide enough; otherwise every fifth.
      const every = T.pxPerYear >= 120 ? 1 : 5;
      if (inGap(y) ? y % 10 === 0 : y % every === 0 || y === Math.ceil(T.start)) {
        ruler.append(el("span", { class: "tick-label", style: `left:${toX(y)}px`, text: y }));
      }
    }
    return ruler;
  }

  function buildGaps() {
    return T.gaps.map((g) => {
      const x0 = toX(g.from), x1 = toX(g.to);
      return el("div", { class: "gap", "aria-hidden": "true", style: `left:${x0}px;width:${x1 - x0}px` },
        el("div", { class: "gap-label", text: `${Math.floor(g.from)}–${Math.floor(g.to)} compressed` }));
    });
  }

  function layoutRow(actPapers) {
    // Greedy lanes so same-month papers stack instead of overlapping.
    const sorted = [...actPapers].sort((a, b) => a.t - b.t);
    const lanes = [];
    const placed = sorted.map((p) => {
      const x = toX(p.t);
      const w = 30 + tagText(p).length * 6.6;
      let lane = lanes.findIndex((end) => end + 10 <= x - 6);
      if (lane === -1) { lane = lanes.length; lanes.push(0); }
      lanes[lane] = x + w;
      return { p, x, lane };
    });
    return { placed, laneCount: Math.max(1, lanes.length) };
  }

  // Only the selected act is opened out into labelled lanes. The others stay as a slim strip
  // of dots over their span, so an act doesn't take up height across years it hasn't reached.
  const COLLAPSED_H = 64;
  function buildRows() {
    return visibleActs().map((act) => {
      const actPapers = papers.filter((p) => p.act === act.id);
      const open = act.id === state.act;
      const laid = layoutRow(actPapers);
      const placed = open ? laid.placed : laid.placed.map((o) => ({ ...o, lane: 0 }));
      const height = open ? Math.max(104, 28 + laid.laneCount * 30) : COLLAPSED_H;
      const x0 = Math.min(...placed.map((o) => o.x)) - 16;
      const x1 = open
        ? Math.max(...placed.map((o) => o.x + 30 + tagText(o.p).length * 6.6)) + 8
        : Math.max(...placed.map((o) => o.x)) + 22;

      const label = el("button", {
        type: "button", class: "row-label", "aria-expanded": "false", "aria-controls": "panel",
        "data-act": act.id, title: `${actLabel(act)}: ${act.title}`,
      },
        el("span", { class: "act-n", "data-text-edit": act.label ? null : "actWord", text: actLabel(act) }),
        el("span", { class: "act-t", text: act.title }),
        el("span", { class: "act-y", text: `${act.years} · ${actPapers.length} paper${actPapers.length === 1 ? "" : "s"}` }));

      const row = el("div", { class: `row${open ? " is-open" : " is-collapsed"}`, "data-act": act.id, style: `width:${chartWidth}px;height:${height}px` },
        placed.length ? el("div", { class: "row-span", style: `left:${x0}px;width:${x1 - x0}px` }) : null,
        label,
        placed.map(({ p, x, lane }) =>
          el("button", {
            type: "button", class: `paper${questionsFor(p.id).length ? " has-q" : ""}`, "data-id": p.id,
            style: `left:${x - 6}px;top:${open ? 14 + lane * 30 : (COLLAPSED_H - 22) / 2}px`,
            "aria-label": `${p.title}, ${authorLine(p)}, ${datePrefixed(p)}`,
          }, el("span", { class: "dot" }), open ? el("span", { class: "tag", text: tagText(p) }) : null)));
      return row;
    });
  }

  function buildTimeline() {
    chartWidth = toX(T.end) + RIGHT_PAD;
    inner.style.width = `${chartWidth}px`;
    const rows = buildRows();
    builtFor = state.act;
    hideCard();
    inner.replaceChildren(buildRuler(), ...buildGaps(),
      ...(rows.length ? rows : [el("p", { class: "all-hidden", text: "All acts are hidden. Turn one on above." })]));
  }

  function renderActToggles() {
    document.getElementById("act-toggles").replaceChildren(...acts.map((a) =>
      el("button", {
        type: "button", class: "chip", "data-act": a.id, "data-toggle": a.id,
        "aria-pressed": String(!hidden.has(a.id)), title: a.title, text: actLabel(a),
      })));
  }
  document.getElementById("act-toggles").addEventListener("click", (e) => {
    const b = e.target.closest("[data-toggle]");
    if (!b) return;
    const id = +b.dataset.toggle;
    hidden.has(id) ? hidden.delete(id) : hidden.add(id);
    saveHidden();
    if (hidden.has(state.act)) { state.act = null; state.paper = null; }
    renderActToggles();
    buildTimeline();
    render();
    document.querySelector(`[data-toggle="${id}"]`).focus();
  });

  function scrollChartTo(x, instant) {
    chart.scrollTo({ left: Math.max(0, x), behavior: reduceMotion || instant ? "auto" : "smooth" });
  }

  function selectAct(id, { scroll = true } = {}) {
    state.act = id;
    if (id == null) state.paper = null;
    render();
    const actPapers = papers.filter((p) => p.act === id);
    if (id != null && scroll && actPapers.length) {
      scrollChartTo(Math.min(...actPapers.map((p) => toX(p.t))) - LEFT_PAD - 10);
    }
  }

  function selectPaper(id, { scroll = true } = {}) {
    const p = paperById[id];
    if (!p) return;
    if (hidden.has(p.act)) { hidden.delete(p.act); saveHidden(); renderActToggles(); buildTimeline(); }
    state.act = p.act;
    state.paper = id;
    render();
    if (scroll) scrollChartTo(toX(p.t) - chart.clientWidth / 2);
    const item = panel.querySelector(`.pitem[data-id="${CSS.escape(id)}"]`);
    if (item) item.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
  }

  function renderChartState() {
    chart.classList.toggle("has-selection", state.act != null);
    inner.querySelectorAll(".row").forEach((row) => {
      const on = +row.dataset.act === state.act;
      row.classList.toggle("is-selected", on);
      row.querySelector(".row-label").setAttribute("aria-expanded", String(on));
    });
    inner.querySelectorAll(".paper").forEach((b) => b.classList.toggle("is-selected", b.dataset.id === state.paper));
  }

  const qTags = (p) => questionsFor(p.id).map((q) =>
    el("button", { type: "button", class: "q-tag", "data-goto-q": q.id, title: q.title, text: qName(q) }));

  function renderPanel() {
    panel.replaceChildren();
    panel.classList.toggle("has-act", state.act != null);
    if (state.act == null) {
      delete panel.dataset.act;
      panel.append(
        el("h2", { "data-text": "panelEmptyTitle", text: txt("panelEmptyTitle") }),
        el("p", { class: "empty", "data-text": "panelEmptyText", text: txt("panelEmptyText") }));
      return;
    }
    const act = actById[state.act];
    panel.dataset.act = act.id;
    const list = papers.filter((p) => p.act === act.id).sort((a, b) => a.t - b.t);
    // Papers are grouped by section (in the order sections first appear in the data),
    // then by date within each section. Papers with no section come first.
    const sections = [...new Set(papers.filter((p) => p.act === act.id).map((p) => p.section || ""))]
      .sort((a, b) => (a === "" ? -1 : b === "" ? 1 : 0));
    const items = [];
    for (const sec of sections) {
      if (sec) items.push(el("li", { class: "psection", text: sec }));
      list.filter((p) => (p.section || "") === sec).forEach((p) => items.push(paperItem(p)));
    }
    panel.append(
      el("h2", {}, `${actLabel(act)}: ${act.title}`, editButton("act", act.id, "Edit act")),
      hlText("p", "summary", act.summary, `act:${act.id}`, "summary"),
      ...(list.length ? [] : [el("p", { class: "empty", "data-text": "noPapers", text: txt("noPapers") })]),
      el("ul", { class: "plist" }, items));
  }

  function paperItem(p) {
    const target = `paper:${p.id}`;
    return el("li", { class: `pitem${p.id === state.paper ? " is-selected" : ""}`, "data-id": p.id },
      el("time", { text: datePrefixed(p) }),
      el("div", {},
        el("a", { class: "ptitle", href: p.link, target: "_blank", rel: "noopener", text: p.title }),
        p.unconfirmed ? el("span", { class: "dagger", title: DAGGER_TIP, text: " †" }) : null,
        qTags(p),
        editButton("paper", p.id),
        el("p", { class: "pmeta authors", text: authorLine(p) }),
        el("p", { class: "pmeta", text: p.journal + (p.published ? ` (pub. ${p.published})` : "") }),
        p.affiliation ? el("p", { class: "pmeta", text: p.affiliation }) : null,
        p.role ? hlText("p", "prole", p.role, target, "role") : null,
        p.note ? el("p", { class: "pnote" },
          el("span", { class: "pnote-label", "data-text": "noteLabel", text: `${txt("noteLabel")}: ` }),
          el("span", { "data-target": target, "data-field": "note" }, richText(p.note, target, "note"))) : null));
  }

  // Edit buttons only exist in edit mode; editor.js handles their clicks.
  function editButton(kind, id, label = "Edit") {
    if (!editing) return null;
    return el("button", { type: "button", class: "edit-btn", "data-edit": kind, "data-id": id, text: label });
  }

  // Delegated events
  inner.addEventListener("click", (e) => {
    const label = e.target.closest(".row-label");
    if (label) {
      const id = +label.dataset.act;
      selectAct(state.act === id ? null : id);
      return;
    }
    const dot = e.target.closest(".paper");
    if (dot) { selectPaper(dot.dataset.id, { scroll: false }); return; }
    // Clicking anywhere on a collapsed row opens that act.
    const row = e.target.closest(".row.is-collapsed");
    if (row && !chart.classList.contains("was-dragged")) selectAct(+row.dataset.act, { scroll: false });
  });

  /* ---------- hover card: a paper's details on hover or keyboard focus ---------- */

  const card = el("div", { class: "hover-card", role: "tooltip", id: "hover-card", hidden: true });
  document.body.append(card);
  function showCard(dot) {
    const p = paperById[dot.dataset.id];
    if (!p) return;
    const act = actById[p.act];
    card.dataset.act = p.act;
    card.replaceChildren(...[
      el("p", { class: "hc-top" }, el("time", { text: datePrefixed(p) }), el("span", { class: "hc-act", text: actLabel(act) }), qTags(p)),
      el("p", { class: "hc-title" }, p.title, p.unconfirmed ? el("span", { class: "dagger", text: " †" }) : null),
      el("p", { class: "pmeta authors", text: authorLine(p) }),
      el("p", { class: "pmeta", text: p.journal + (p.published ? ` (pub. ${p.published})` : "") }),
      p.affiliation ? el("p", { class: "pmeta", text: p.affiliation }) : null,
      p.role ? el("p", { class: "prole", text: p.role }) : null].filter(Boolean));
    card.hidden = false;
    const r = dot.getBoundingClientRect();
    const w = card.offsetWidth, h = card.offsetHeight;
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    const left = Math.max(8, Math.min(r.left, vw - w - 8));
    const below = r.bottom + 8 + h <= vh || r.top - 8 - h < 0;
    card.style.left = `${left}px`;
    card.style.top = `${below ? r.bottom + 8 : r.top - 8 - h}px`;
    dot.setAttribute("aria-describedby", "hover-card");
  }
  function hideCard() { card.hidden = true; }
  inner.addEventListener("mouseover", (e) => {
    const dot = e.target.closest(".paper");
    if (dot && !chart.classList.contains("is-dragging")) showCard(dot);
  });
  inner.addEventListener("mouseout", (e) => {
    const dot = e.target.closest(".paper");
    if (dot && !dot.contains(e.relatedTarget)) hideCard();
  });
  inner.addEventListener("focusin", (e) => { const dot = e.target.closest(".paper"); if (dot) showCard(dot); });
  inner.addEventListener("focusout", hideCard);
  chart.addEventListener("scroll", hideCard, { passive: true });
  window.addEventListener("scroll", hideCard, { passive: true });
  panel.addEventListener("click", (e) => {
    if (e.target.closest("a, button, mark")) return;
    if (String(window.getSelection())) return; // selecting text to comment on, not clicking
    const item = e.target.closest(".pitem");
    if (item) selectPaper(item.dataset.id);
  });

  document.getElementById("btn-earlier").addEventListener("click", () => scrollChartTo(chart.scrollLeft - chart.clientWidth * 0.7));
  document.getElementById("btn-later").addEventListener("click", () => scrollChartTo(chart.scrollLeft + chart.clientWidth * 0.7));

  // Drag to pan (mouse only; touch scrolls natively)
  (() => {
    let startX = 0, startScroll = 0, down = false;
    chart.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || e.target.closest("button")) return;
      down = true; startX = e.clientX; startScroll = chart.scrollLeft;
      chart.setPointerCapture(e.pointerId);
    });
    chart.addEventListener("pointermove", (e) => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 3) chart.classList.add("is-dragging");
      chart.scrollLeft = startScroll - dx;
    });
    const end = (e) => {
      if (!down) return;
      down = false;
      if (chart.classList.contains("is-dragging")) {
        chart.classList.add("was-dragged");
        setTimeout(() => chart.classList.remove("was-dragged"), 0);
      }
      chart.classList.remove("is-dragging");
      if (chart.hasPointerCapture(e.pointerId)) chart.releasePointerCapture(e.pointerId);
    };
    chart.addEventListener("pointerup", end);
    chart.addEventListener("pointercancel", end);
  })();

  // Keyboard: arrows pan the chart when it has focus
  chart.addEventListener("keydown", (e) => {
    if (e.target !== chart) return;
    if (e.key === "ArrowRight") { chart.scrollBy({ left: 160 }); e.preventDefault(); }
    if (e.key === "ArrowLeft") { chart.scrollBy({ left: -160 }); e.preventDefault(); }
  });

  /* ---------- formatted text (question descriptions) ----------
     A small, safe subset of Markdown, built as DOM nodes (never innerHTML):
       blank line        new paragraph
       - item            bullet list
       **bold** *italic* [link text](https://…)
       ![caption](img:ID)            an image uploaded in edit mode (stored in "images")
       ![caption](images/plot.png)   an image file committed under site/images/ */
  const IMG_LINE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;
  function imageSrc(ref) {
    if (ref.startsWith("img:")) return images[ref.slice(4)]?.src || null;
    if (/^(https?:\/\/|data:image\/)/i.test(ref)) return ref;
    if (/^[\w./-]+$/.test(ref) && !ref.includes("..")) return ref; // relative path inside site/
    return null;
  }
  function inline(text) {
    const out = [];
    const re = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
    let at = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > at) out.push(text.slice(at, m.index));
      if (m[1] != null) out.push(el("strong", {}, inline(m[1])));
      else if (m[2] != null) out.push(el("em", {}, inline(m[2])));
      else out.push(el("a", { href: m[4], target: "_blank", rel: "noopener", text: m[3] }));
      at = re.lastIndex;
    }
    if (at < text.length) out.push(text.slice(at));
    return out;
  }
  function figure(caption, ref) {
    const src = imageSrc(ref);
    if (!src) return el("p", { class: "md-missing", text: `[Image not found: ${ref}]` });
    return el("figure", { class: "md-fig" },
      el("button", { type: "button", class: "md-img", "data-zoom": "", title: "Click to enlarge" },
        el("img", { src, alt: caption || "", loading: "lazy" })),
      caption ? el("figcaption", {}, inline(caption)) : null);
  }
  function renderMarkdown(text) {
    const out = [];
    for (const block of text.split(/\n\s*\n/)) {
      let para = [], list = null;
      const flushPara = () => { if (para.length) out.push(el("p", {}, inline(para.join(" ")))); para = []; };
      const flushList = () => { if (list) out.push(list); list = null; };
      for (const raw of block.split("\n")) {
        const line = raw.trim();
        if (!line) continue;
        const img = line.match(IMG_LINE);
        if (img) { flushPara(); flushList(); out.push(figure(img[1], img[2])); continue; }
        const bullet = line.match(/^[-*]\s+(.*)$/);
        if (bullet) { flushPara(); (list ||= el("ul", {})).append(el("li", {}, inline(bullet[1]))); continue; }
        flushList();
        para.push(line);
      }
      flushPara(); flushList();
    }
    return out;
  }

  // Enlarge an image in a lightbox.
  const lightbox = el("dialog", { class: "lightbox", "aria-label": "Image" });
  document.body.append(lightbox);
  lightbox.addEventListener("click", () => lightbox.close());
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-zoom]");
    if (!b || document.body.classList.contains("is-text-editing")) return;
    const img = b.querySelector("img");
    const cap = b.parentElement.querySelector("figcaption");
    lightbox.replaceChildren(el("img", { src: img.src, alt: img.alt }), cap ? el("p", { text: cap.textContent }) : null);
    lightbox.showModal();
  });

  /* ---------- research questions ---------- */

  const qWrap = document.getElementById("questions");

  function renderQuestions() {
    const kids = [];
    if (editing) {
      kids.push(el("div", { class: "q-toolbar" },
        el("button", { type: "button", class: "edit-btn", "data-edit": "question", "data-id": "", text: "Add question" }),
        el("span", { class: "q-tip", text: "Tip: select text in a paper's role or note (Timeline view) to highlight it and comment." })));
    }
    if (txt("researchClaim") || editing) {
      kids.push(el("p", { class: `q-claim${txt("researchClaim") ? "" : " is-empty"}`, "data-text": "researchClaim", text: txt("researchClaim") || "(No overall claim. Use Edit page text to add one.)" }));
    }
    if (!questions.length) kids.push(el("p", { class: "empty", "data-text": "researchEmpty", text: txt("researchEmpty") }));
    questions.forEach((q, i) => {
      const linked = (q.papers || []).map((id) => paperById[id]).filter(Boolean).sort((a, b) => a.t - b.t);
      const hls = highlights.filter((h) => h.question === q.id);
      kids.push(el("article", { class: "question", id: `q-${q.id}`, "data-id": q.id },
        el("div", { class: "q-body" },
          el("p", { class: "q-label" }, el("span", { class: "q-num", text: q.tag || `Q${i + 1}` }), q.label ? ` ${q.label}` : null),
          el("h3", {}, q.title, editButton("question", q.id)),
          q.body ? el("div", { class: "q-text" }, renderMarkdown(q.body)) : null,
          linked.length ? el("div", { class: "q-section" },
            el("h4", { "data-text": "researchPapers", text: txt("researchPapers") }),
            el("ul", { class: "q-papers" }, linked.map((p) =>
              el("li", { "data-act": p.act },
                el("button", { type: "button", class: "q-paper", "data-goto-paper": p.id },
                  el("span", { class: "dot" }), el("strong", { text: tagText(p) }), ` ${p.title}`),
                p.role ? el("span", { class: "q-paper-role", text: p.role }) : null)))) : null,
          hls.length ? el("div", { class: "q-section" },
            el("h4", { "data-text": "researchHighlights", text: txt("researchHighlights") }),
            el("ul", { class: "q-hls" }, hls.map((h) => {
              const [kind, id] = h.target.split(":");
              const src = kind === "paper" ? paperById[id] : actById[+id];
              return el("li", {},
                el("blockquote", { text: h.quote }),
                h.comment ? el("p", { class: "hl-comment", text: h.comment }) : null,
                src ? el("button", {
                  type: "button", class: "q-src", ...(kind === "paper" ? { "data-goto-paper": id } : { "data-goto-act": id }),
                  text: kind === "paper" ? `${tagText(src)}, ${h.field}` : `${actLabel(src)}, ${h.field}`,
                }) : null,
                editButton("highlight", h.id, "Edit comment"));
            }))) : null)));
    });
    qWrap.replaceChildren(...kids);
  }
  qWrap.addEventListener("click", (e) => {
    const p = e.target.closest("[data-goto-paper]");
    if (p) { showView("timeline"); selectPaper(p.dataset.gotoPaper); return; }
    const a = e.target.closest("[data-goto-act]");
    if (a) { showView("timeline"); selectAct(+a.dataset.gotoAct); }
  });

  function showQuestion(id) {
    showView("research");
    const card = document.getElementById(`q-${id}`);
    if (!card) return;
    card.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
    card.classList.remove("flash");
    void card.offsetWidth; // restart the animation
    card.classList.add("flash");
  }

  /* ---------- table ---------- */

  // Two classification fields. Stored values are fixed; the shown words are page text.
  const APPROACH = { theory: "approachTheory", experiment: "approachExperiment" };
  const AREA = { astrophysics: "areaAstro", cosmology: "areaCosmo", particle: "areaParticle" };
  const approachLabel = (p) => (APPROACH[p.approach] ? txt(APPROACH[p.approach]) : "");
  const areaLabel = (p) => (AREA[p.area] ? txt(AREA[p.area]) : "");
  const tagCell = (cls, key, map, label) => (map[key]
    ? el("td", {}, el("span", { class: `tag ${cls}`, "data-v": key, text: label }))
    : el("td", { class: "empty-cell", text: "—" }));

  const COLS = [
    { key: "date", label: "colDate", get: (p) => p.t, num: true },
    { key: "title", label: "colTitle", get: (p) => p.title.replace(/^\[/, "") },
    { key: "author", label: "colAuthors", get: (p) => surname(firstAuthor(p)) },
    { key: "journal", label: "colJournal", get: (p) => p.journal },
    { key: "affiliation", label: "colAffiliation", get: (p) => p.affiliation || "" },
    { key: "approach", label: "colApproach", get: approachLabel },
    { key: "area", label: "colArea", get: areaLabel },
    { key: "act", label: "colAct", get: (p) => p.act, num: true },
    { key: "link", label: "colLink", get: (p) => p.link },
  ];
  const tableState = { sort: "date", dir: 1, q: "", acts: new Set() };

  const thead = document.querySelector("#table thead");
  const tbody = document.querySelector("#table tbody");
  const countEl = document.getElementById("count");
  const qInput = document.getElementById("q");

  function renderHead() {
    thead.replaceChildren(el("tr", {}, COLS.map((c) => {
      const active = tableState.sort === c.key;
      const arrow = active ? (tableState.dir === 1 ? "↑" : "↓") : "";
      return el("th", { scope: "col", "aria-sort": active ? (tableState.dir === 1 ? "ascending" : "descending") : "none" },
        el("button", { type: "button", class: "sort-btn", "data-key": c.key },
          el("span", { "data-text": c.label, text: txt(c.label) }),
          el("span", { class: "arrow", "aria-hidden": "true", text: arrow })));
    })));
  }

  function renderChips() {
    const wrap = document.getElementById("chips");
    wrap.replaceChildren(...acts.map((a) =>
      el("button", {
        type: "button", class: "chip", "data-act": a.id,
        "aria-pressed": String(tableState.acts.has(a.id)), title: a.title, text: actLabel(a),
      })));
  }

  function renderRows() {
    const col = COLS.find((c) => c.key === tableState.sort);
    const q = tableState.q.trim().toLowerCase();
    const rows = papers.filter((p) => {
      if (tableState.acts.size && !tableState.acts.has(p.act)) return false;
      if (!q) return true;
      return [p.title, authorLine(p), p.journal, p.affiliation, approachLabel(p), areaLabel(p), p.role, p.note, p.section, actById[p.act].title, dateLabel(p.date)]
        .join(" ").toLowerCase().includes(q);
    });
    rows.sort((a, b) => {
      const va = col.get(a), vb = col.get(b);
      // Blank values always sink to the bottom, whichever way the column is sorted.
      if (va === "" && vb !== "") return 1;
      if (vb === "" && va !== "") return -1;
      const c = col.num ? va - vb : String(va).localeCompare(String(vb), "en", { sensitivity: "base" });
      return c * tableState.dir || a.t - b.t;
    });

    tbody.replaceChildren(...rows.map((p) =>
      el("tr", {},
        el("td", { class: "date", text: datePrefixed(p) }),
        el("td", { class: "title" }, p.title,
          p.unconfirmed ? el("span", { class: "dagger", title: DAGGER_TIP, text: " †" }) : null,
          qTags(p),
          editButton("paper", p.id),
          p.role ? el("p", { class: "trole", text: p.role }) : null),
        el("td", { class: "authors", text: authorLine(p) }),
        el("td", { class: "journal", text: p.journal }),
        p.affiliation ? el("td", { text: p.affiliation }) : el("td", { class: "empty-cell", text: "—" }),
        tagCell("tag-approach", p.approach, APPROACH, approachLabel(p)),
        tagCell("tag-area", p.area, AREA, areaLabel(p)),
        el("td", { class: "act-cell", "data-act": p.act, title: actById[p.act].title, text: actLabel(actById[p.act]) }),
        el("td", {}, el("a", { href: p.link, target: "_blank", rel: "noopener", text: txt("linkText") })))));

    if (!rows.length) {
      tbody.append(el("tr", {}, el("td", { colspan: COLS.length, class: "no-match", "data-text": "noMatch", text: txt("noMatch") })));
    }
    countEl.textContent = txt("countText", { n: rows.length, total: papers.length });
    countEl.dataset.textEdit = "countText";
  }

  thead.addEventListener("click", (e) => {
    const b = e.target.closest(".sort-btn");
    if (!b) return;
    const key = b.dataset.key;
    if (tableState.sort === key) tableState.dir *= -1;
    else { tableState.sort = key; tableState.dir = 1; }
    renderHead();
    renderRows();
    thead.querySelector(`.sort-btn[data-key="${key}"]`).focus();
  });
  document.getElementById("chips").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    const id = +b.dataset.act;
    tableState.acts.has(id) ? tableState.acts.delete(id) : tableState.acts.add(id);
    renderChips();
    renderRows();
    document.querySelector(`#chips .chip[data-act="${id}"]`).focus();
  });
  qInput.addEventListener("input", () => { tableState.q = qInput.value; renderRows(); });

  /* ---------- views (top menu) and draft note ---------- */

  const VIEWS = ["timeline", "research", "table"];
  const tabs = Object.fromEntries(VIEWS.map((v) => [v, document.getElementById(`tab-${v}`)]));
  const views = Object.fromEntries(VIEWS.map((v) => [v, document.getElementById(`view-${v}`)]));
  let currentView = "timeline";

  function showView(name, { focus = false } = {}) {
    currentView = name;
    for (const k of VIEWS) {
      const on = k === name;
      tabs[k].setAttribute("aria-selected", String(on));
      tabs[k].tabIndex = on ? 0 : -1;
      views[k].hidden = !on;
    }
    if (focus) tabs[name].focus();
    history.replaceState(null, "", location.pathname + location.search + `#${name}`);
  }
  VIEWS.forEach((name, i) => {
    const btn = tabs[name];
    btn.addEventListener("click", () => {
      if (document.body.classList.contains("is-text-editing")) return;
      showView(name);
    });
    btn.addEventListener("keydown", (e) => {
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      showView(VIEWS[(i + step + VIEWS.length) % VIEWS.length], { focus: true });
      e.preventDefault();
    });
  });

  function renderDraftNote() {
    const unverified = papers.filter((p) => !p.verified).length;
    const note = document.getElementById("draft-note");
    note.hidden = !unverified;
    note.textContent = txt("draftNote", { n: unverified, total: papers.length });
    note.dataset.textEdit = "draftNote";
  }

  /* ---------- go ---------- */

  let builtFor; // which act was open when the timeline was last built
  function render() {
    if (builtFor !== state.act) buildTimeline();
    renderChartState();
    renderPanel();
  }
  function renderAll() {
    // Drop selections and filters that point at acts or papers that no longer exist.
    if (state.act != null && !actById[state.act]) state.act = null;
    if (state.paper != null && !papers.some((p) => p.id === state.paper && p.act === state.act)) state.paper = null;
    tableState.acts.forEach((id) => { if (!actById[id]) tableState.acts.delete(id); });
    closePop();
    applyStaticText();
    renderActToggles();
    buildTimeline();
    render();
    renderQuestions();
    renderHead();
    renderChips();
    renderRows();
    renderDraftNote();
  }
  renderAll();
  const initial = location.hash.slice(1);
  showView(VIEWS.includes(initial) ? initial : "timeline");
  // Open on the first visible act rather than the start of the axis (which may hold early prehistory).
  (() => {
    const firstAct = visibleActs()[0];
    const first = firstAct ? papers.filter((p) => p.act === firstAct.id) : [];
    if (first.length) chart.scrollLeft = Math.max(0, Math.min(...first.map((p) => toX(p.t))) - LEFT_PAD - 10);
  })();

  // Small hook for site/editor.js. The viewer works without it.
  window.AxionApp = {
    setData(doc) { loadData(doc); renderAll(); },
    setEditing(on) { editing = on; renderAll(); },
    selectPaper: (id) => { showView("timeline"); selectPaper(id); },
    showQuestion,
    showView,
    DEFAULT_TEXT,
    text: txt,
  };
})();
