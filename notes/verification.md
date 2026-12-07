# Verification checklist

`data/papers.json` holds 65 axion papers in six acts. The 171-entry merged skeleton (with the
inflation, WIMP, generic dark matter, lecture and preprint entries that were cut) is in git
history, commit 86d73b9. Every entry still has `"verified": false`. The site shows a "Draft" note
counting unverified entries; it disappears when the count reaches zero.

## Conventions in the data
- **Dates.** The main `date` is the one the skeleton leads with. `dateKind: "received"` means a
  received date (the Notion dates are received dates); `published` then holds the publication
  date where it was confirmed. Year-only dates are spread across their year on the timeline.
- **† / `unconfirmed`.** Not confirmed in the search so far. A † inside a role line marks only
  that claim, not the whole entry.
- **`[Bracketed titles]`** are placeholders where the skeleton gave only a reference. Their links
  search INSPIRE by journal reference instead of title.
- Grouped items in the skeleton (e.g. "the lab run against the weak-scale axion", the 1986
  variant-axion revival) are split into one entry per paper, sharing a section and role line.

## How to verify
1. `python3 scripts/verify_inspire.py` (needs internet; not yet run against the live API,
   so test on a few entries first). It skips bracketed titles.
2. Read `outputs/verification-report.md`, correct `data/papers.json`, set `verified: true`.
3. `python3 scripts/build.py` to regenerate `site/data.js`.

## Corrections already applied to the Gemini text
- **Donnelly et al., "Do Axions Exist?"** A critical review with somewhat pessimistic
  conclusions, not the SLAC electron beam-dump result. That is Riordan et al., PRL 59, 755 (1987).
- **Ipser–Sikivie.** Title is "Can Galactic Halos Be Made of Axions?", not "Are…".
- **Stecker–Shafi.** Title is "Axions and the Evolution of Structure in the Universe"; it is about
  ~10⁶ M☉ axion clumps from walls and strings, not hot dark matter.
- **Raffelt–Dearborn.** The horizontal-branch limit g_aγγ ≲ 0.66×10⁻¹⁰ GeV⁻¹ is Ayala et al. 2014.
- **Davis 1985** ("Goldstone Bosons in String Models…") says global-string loops decay too fast to
  seed galaxies. Axion DM from strings is "Cosmic Axions from Cosmic Strings," PLB 180, 225 (1986).
- **Dine–Fischler.** No "anthropic dilution window" found in the abstract. The inflationary window
  is later work, e.g. Turner–Wilczek, "Inflationary Axion Cosmology," PRL 66, 5 (1991).
- **Sato.** Higgs emission is Sato & Sato, PTP 54, 1564 (1975)†; the 1978 axion paper is PTP 60,
  1942. Gemini's "PTP 59, 1178" not confirmed.
- **Wilczek and Weinberg dates.** Gemini says Oct/Nov 1977; the Notion received dates (Nov/Dec
  1977) are kept.

## Still open
- **RBF magnet.** Sources conflict: 8.5 T solenoid with 16 K noise and sensitivity 10²–10³ above
  QCD-axion models, versus a 10 L copper cavity and a 6 T magnet. Check Wuensch et al. 1989.
- **Part 2 premise.** That PQ citations "began an exponential climb around 2009–2011" is Gemini's
  assertion, unverified (no INSPIRE access). Its "multi-ton xenon detectors" by 2010 is anachronistic.
- **Unconfirmed Gemini items** kept in with †: Goldman–Hoffman, Kogut–Susskind, Nelson.
- **Testing the surge.** Pull the citation CSV and line it up against the Part 2 dates, with
  comparators.
- **Affiliations** were carried over from the first draft for 18 entries and are blank elsewhere.
- **Links** are INSPIRE searches, not DOIs.
