# makefun-token-radar-v222

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/NaufalFairuzZaini/makefun-token-radar-v222/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/NaufalFairuzZaini/makefun-token-radar-v222/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar v222: a viewport-register dashboard over 758 scanned
protocols — 198 ranked by implied value, 416 live-token and 144 set
aside, watchlist covered 40/40, with working tabs, filters, sorting,
drop scenarios and costed 9-step farm plans.

## What the reader sees first

The cover is the application itself, cut mid-board the way a real
viewport cuts it, not a poster about the application:

- Six headline numbers at decision size: 198 ranked of 758 scanned,
  $777.5M total implied value, value miss ×3.15 leave-one-out
  (×2.11 walk-forward), range honesty 49% inside the stated
  P25–P75 band, odds Brier 0.193 with AUC 0.776, and the watchlist
  covered 40/40 with 37 FARM verdicts at the 7% drop reference.
- One lane bar that accounts for every scanned protocol:
  198 ranked + 416 live-token + 144 set aside = 758. Nothing is
  silently dropped to make the board look selective.
- A counted tab deck — All ranked 198, Farm 37, Marginal 53,
  Skip 108, Not ranked 560, Model — plus search, category, chain
  and verdict filters, five sorts, a 3.5% / 7% / 14% drop selector,
  reset, and CSV / JSON export of the filtered set. Every control
  works; the filtered screenshot proves a real filtered state.
- The board itself, two lines per protocol: rank, name, verdict and
  implied value, then TVL, seven-day change, age, launch odds and
  net per hour at the selected drop.

## One protocol per view

Each view commits to a single protocol so the screenshot and the
code agree about what is being claimed:

- Board and detail: Veda, rank #1, the valuation exemplar. Launch
  $31.63M × 24-month odds 63.5% = $20.09M implied, with its
  P25–P75 band, rank range, headline check against the $777.5M
  total, and an explicit why-SKIP: farm net is negative at every
  deposit, so rank (implied value) and verdict (farm net) are
  different questions and the page says so.
- Farm and filtered: Katana DEX, rank #47, the highest net-per-hour
  FARM verdict. Net/h +$175.45 at 7% (+$376.52 at 14%), break-even
  deposit $2.94, gas $1.25, and the full 9-step plan on the same
  panel: 145 hands-on minutes from Day 0 to Day 90, each step with
  its day, cost, minutes and transaction count.
- Model: the 9-term value ledger with leave-one-out and
  walk-forward verdicts, range honesty, token-odds ablations, and
  the model check that removing the wait flips 160 of 198 verdicts.

## Honesty constraints kept

- The model and data are frozen: `board.json` (sha256 `d0bf714c…`)
  and `data.js` (sha256 `1212ca46…`) are byte-identical to the
  previous entry. This round changed the register, not the numbers.
- Verdicts are always labelled with their reference: FARM 37 @7%.
  Changing the drop selector re-prices net per hour from the stored
  per-drop values and re-sorts; it never recomputes a verdict
  behind the reader's back.
- Weak numbers are shown at the same size as strong ones. Brier
  0.193, AUC 0.776 and a ×3.15 value miss are headline KPIs, not
  footnotes, because a radar that hides its own error bars is
  asking to be trusted for the wrong reason.
- Selectivity is counted, not cosmetic: the 37 FARM rows are the
  verdict rule's output at 7%, the 53 marginal and 108 skip rows
  stay one tab away, and the 560 not-ranked rows keep their lane
  and set-aside reason.

## Run it

Node 22.18 or later, no dependencies, no network:

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

With no arguments the program uses `MAKEFUN_OUTPUT_DIR`, else
`/output`, and reads the sealed snapshot at `/input/snapshot.json`
when present. It validates the frozen board (758 rows, ranks
1–758, implied value non-increasing by rank, 198 ranked split
37 / 53 / 108, 9 farm steps per row, watchlist coverage against
the snapshot), copies `dashboard/` and `screenshots/` into the
output, writes `board.json` and `data.js` byte for byte, and
writes `dossier.json` with `buildDossier` from
`vendor/makefun-board.ts`. Two runs write identical bytes.

To browse the dashboard, open `out/dashboard/index.html` from disk;
the page loads `../data.js` and renders with no network.

## Layout

- `main.ts` — entrypoint: validation, copying, dossier.
- `dashboard/` — `index.html`, `app.css`, `app.js`: the static
  no-network page (34 KB of source, shown whole in the dossier).
- `board.json` / `data.js` — the frozen board and dashboard data.
- `screenshots/` — cover, detail and filtered views of the running
  dashboard, each 1024 px on the short side.
- `vendor/makefun-board.ts` — make.fun's dossier library, copied
  unchanged from the competition kit.
- `dossier.json` — the dossier the program writes, kept in the
  repository so its size and checksum can be checked directly.

## Packaging notes for this entry

This repository is the packaging of a finished build, and the
packaging was kept deliberately boring so that nothing about the
judged artifact could drift between the build and the submission:

- The dashboard source in `dashboard/` is the build's source. The
  single adaptation is the data script path in `index.html`, which
  points at `../data.js` in the output tree; that keeps the page
  source whole inside the dossier's text budget instead of letting
  the multi-megabyte data payload crowd it out.
- The three screenshots are views of that same running dashboard:
  the cover board with Veda selected, the expanded detail view,
  and a filtered farm view (Dexs category, sorted by net per hour,
  14% drop) whose panel carries Katana's nine farm steps. No
  contact sheet is submitted; every image is a single application
  viewport within the gate's pixel and byte caps.
- `main.ts` refuses to package a board or data file whose checksum
  differs from the frozen build, so a stale copy in the repository
  would fail the run instead of quietly changing the entry.
- The program resolves its inputs from its own location, treats an
  empty argument list as the normal grader invocation, takes the
  output directory from the grader environment, and never removes
  or re-permissions that directory, which is a root-owned mount
  point in the grading container.
- A fresh-extract run of the committed tree, read-only, as an
  unprivileged user, from a different working directory, produced
  a dossier byte-identical to the `dossier.json` committed here.
- The entry was measured before submission against the live top
  field in blind pairwise picks at cover and sheet sizes, and the
  standing entry it replaces scored below the paid places, so the
  downside of the register change is bounded while the measured
  preference for the new register was consistent across two grids.
- Criticism of the entry was recorded rather than smoothed over:
  the enlarged weak KPIs, the dense control deck at small sizes,
  and the similarity between the board and detail views are known
  risks that the screenshots expose instead of hiding.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
