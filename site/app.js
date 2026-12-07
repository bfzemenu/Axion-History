(() => {
  "use strict";

  // Data is swappable at runtime (edit mode replaces it), so these are reassigned by loadData().
  let T, acts, papers, actById;
  let editing = false;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
  const actLabel = (a) => a.label || `Act ${a.id}`;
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
  function loadData(doc) {
    ({ timeline: T, acts, papers } = doc);
    actById = Object.fromEntries(acts.map((a) => [a.id, a]));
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
      if (inGap(y) ? y % 10 === 0 : major || y === Math.ceil(T.start)) {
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

  function buildRows() {
    return acts.map((act) => {
      const actPapers = papers.filter((p) => p.act === act.id);
      const { placed, laneCount } = layoutRow(actPapers);
      const height = Math.max(104, 28 + laneCount * 30);
      const x0 = Math.min(...placed.map((o) => o.x)) - 16;
      const x1 = Math.max(...placed.map((o) => o.x + 30 + tagText(o.p).length * 6.6)) + 8;

      const label = el("button", {
        type: "button", class: "row-label", "aria-expanded": "false", "aria-controls": "panel",
        "data-act": act.id,
      },
        el("span", { class: "act-n", text: actLabel(act) }),
        el("span", { class: "act-t", text: act.title }),
        el("span", { class: "act-y", text: act.years }));

      const row = el("div", { class: "row", "data-act": act.id, style: `width:${chartWidth}px;height:${height}px` },
        placed.length ? el("div", { class: "row-span", style: `left:${x0}px;width:${x1 - x0}px` }) : null,
        label,
        placed.map(({ p, x, lane }) =>
          el("button", {
            type: "button", class: "paper", "data-id": p.id,
            style: `left:${x - 6}px;top:${14 + lane * 30}px`,
            title: `${p.title} (${authorLine(p)}, ${datePrefixed(p)})`,
          }, el("span", { class: "dot" }), el("span", { class: "tag", text: tagText(p) }))));
      return row;
    });
  }

  function buildTimeline() {
    chartWidth = toX(T.end) + RIGHT_PAD;
    inner.style.width = `${chartWidth}px`;
    inner.replaceChildren(buildRuler(), ...buildGaps(), ...buildRows());
  }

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
    const p = papers.find((q) => q.id === id);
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

  function renderPanel() {
    panel.replaceChildren();
    panel.classList.toggle("has-act", state.act != null);
    if (state.act == null) {
      delete panel.dataset.act;
      panel.append(
        el("h2", { text: "Pick an act" }),
        el("p", { class: "empty", text: "Select an act on the timeline to read what happens in it and see its papers." }));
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
      el("p", { class: "summary", text: act.summary }),
      ...(list.length ? [] : [el("p", { class: "empty", text: "No papers in this act yet." })]),
      el("ul", { class: "plist" }, items));
  }

  function paperItem(p) {
    return el("li", { class: `pitem${p.id === state.paper ? " is-selected" : ""}`, "data-id": p.id },
      el("time", { text: datePrefixed(p) }),
      el("div", {},
        el("a", { class: "ptitle", href: p.link, target: "_blank", rel: "noopener", text: p.title }),
        p.unconfirmed ? el("span", { class: "dagger", title: DAGGER_TIP, text: " †" }) : null,
        editButton("paper", p.id),
        el("p", { class: "pmeta authors", text: authorLine(p) }),
        el("p", { class: "pmeta", text: p.journal + (p.published ? ` (pub. ${p.published})` : "") }),
        p.affiliation ? el("p", { class: "pmeta", text: p.affiliation }) : null,
        p.role ? el("p", { class: "prole", text: p.role }) : null));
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
    if (dot) selectPaper(dot.dataset.id, { scroll: false });
  });
  panel.addEventListener("click", (e) => {
    if (e.target.closest("a, .edit-btn")) return;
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

  /* ---------- table ---------- */

  const COLS = [
    { key: "date", label: "Date", get: (p) => p.t, num: true },
    { key: "title", label: "Title", get: (p) => p.title.replace(/^\[/, "") },
    { key: "author", label: "Authors", get: (p) => surname(firstAuthor(p)) },
    { key: "journal", label: "Journal", get: (p) => p.journal },
    { key: "affiliation", label: "Affiliation", get: (p) => p.affiliation || "" },
    { key: "act", label: "Act", get: (p) => p.act, num: true },
    { key: "link", label: "Link", get: (p) => p.link },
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
          c.label, el("span", { class: "arrow", "aria-hidden": "true", text: arrow })));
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
      return [p.title, authorLine(p), p.journal, p.affiliation, p.role, p.section, actById[p.act].title, dateLabel(p.date)]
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
          editButton("paper", p.id),
          p.role ? el("p", { class: "trole", text: p.role }) : null),
        el("td", { class: "authors", text: authorLine(p) }),
        el("td", { class: "journal", text: p.journal }),
        p.affiliation ? el("td", { text: p.affiliation }) : el("td", { class: "empty-cell", text: "—" }),
        el("td", { class: "act-cell", "data-act": p.act, title: actById[p.act].title, text: actLabel(actById[p.act]) }),
        el("td", {}, el("a", { href: p.link, target: "_blank", rel: "noopener", text: "INSPIRE" })))));

    if (!rows.length) {
      tbody.append(el("tr", {}, el("td", { colspan: COLS.length, class: "no-match", text: "No papers match. Clear the search or the act filters." })));
    }
    countEl.textContent = `${rows.length} of ${papers.length} papers`;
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
    document.querySelector(`.chip[data-act="${id}"]`).focus();
  });
  qInput.addEventListener("input", () => { tableState.q = qInput.value; renderRows(); });

  /* ---------- tabs and draft note ---------- */

  const tabs = { timeline: document.getElementById("tab-timeline"), table: document.getElementById("tab-table") };
  const views = { timeline: document.getElementById("view-timeline"), table: document.getElementById("view-table") };

  function showView(name, { focus = false } = {}) {
    for (const k of Object.keys(tabs)) {
      const on = k === name;
      tabs[k].setAttribute("aria-selected", String(on));
      tabs[k].tabIndex = on ? 0 : -1;
      views[k].hidden = !on;
    }
    if (focus) tabs[name].focus();
    history.replaceState(null, "", `#${name}`);
  }
  Object.entries(tabs).forEach(([name, btn]) => {
    btn.addEventListener("click", () => showView(name));
    btn.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        showView(name === "timeline" ? "table" : "timeline", { focus: true });
        e.preventDefault();
      }
    });
  });

  function renderDraftNote() {
    const unverified = papers.filter((p) => !p.verified).length;
    const note = document.getElementById("draft-note");
    note.hidden = !unverified;
    note.textContent = `Draft: ${unverified} of ${papers.length} entries are still being checked against INSPIRE.`;
  }

  /* ---------- go ---------- */

  function render() {
    renderChartState();
    renderPanel();
  }
  function renderAll() {
    // Drop selections and filters that point at acts or papers that no longer exist.
    if (state.act != null && !actById[state.act]) state.act = null;
    if (state.paper != null && !papers.some((p) => p.id === state.paper && p.act === state.act)) state.paper = null;
    tableState.acts.forEach((id) => { if (!actById[id]) tableState.acts.delete(id); });
    buildTimeline();
    render();
    renderHead();
    renderChips();
    renderRows();
    renderDraftNote();
  }
  renderAll();
  showView(location.hash === "#table" ? "table" : "timeline");
  // Open on the first act rather than the start of the axis (which may hold early prehistory).
  (() => {
    const first = papers.filter((p) => p.act === acts[0].id);
    if (first.length) chart.scrollLeft = Math.max(0, Math.min(...first.map((p) => toX(p.t))) - LEFT_PAD - 10);
  })();

  // Small hook for site/editor.js. The viewer works without it.
  window.AxionApp = {
    setData(doc) { loadData(doc); renderAll(); },
    setEditing(on) { editing = on; renderAll(); },
    selectPaper: (id) => selectPaper(id),
    showView,
  };
})();
