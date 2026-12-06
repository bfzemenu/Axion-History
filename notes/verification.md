# Verification checklist

Every entry in `data/papers.json` was typed from memory and has `"verified": false`.
The site shows a "Draft" note counting unverified entries; it disappears when the count
reaches zero.

## How to verify
1. `python3 scripts/verify_inspire.py` (needs internet; not yet run against the live API,
   so test on a few entries first).
2. Read `outputs/verification-report.md`, correct `data/papers.json`, set `verified: true`.
3. `python3 scripts/build.py` to regenerate `site/data.js`.

## Fields most likely to be wrong
- **Affiliations.** Blank where I wasn't sure; filled ones are first author at the time of
  publication and still need checking. 't Hooft (1976) in particular was moving between
  Utrecht and Harvard.
- **Months.** Year-only entries (e.g. Zhitnitsky 1980) are drawn mid-year.
- **Author lists** for large collaborations are shortened to the first author plus "et al.".
- **Links** are INSPIRE title searches, not DOIs. Replace with DOI or arXiv links once verified.

## Not yet in the data
- The WIMP side of the story (Lee–Weinberg 1977, Steigman–Turner 1985, Goodman–Witten 1985)
  as comparators, and the WIMP direct-detection nulls that Act 6 refers to.
- Kim–Shifman–Vainshtein–Zakharov (KSVZ) and DFSZ are only partly represented (Kim 1979,
  SVZ 1980, DFS 1981; Zhitnitsky 1980 stands in for DFSZ).
- The citation analysis from the earlier chat. It would add a chart view per paper.
- Anything from Brubaker's chapter: the source for the narrative is still to be checked
  against it.
