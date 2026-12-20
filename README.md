# Destila — Plan Readiness Score

**Full-stack take-home · Darshan R · 20 December 2026**

> How much of this month's plan can we actually build on time — and what one thing should we chase first?

Destila reads production plans, purchase orders, receipts, inventory snapshots, quality checks and sales orders, and gives one explainable number: the share of the month's planned value expected to be built inside the month, using only information available on a chosen date. A value-chain inbox shows the procurement problems behind that number.

**Current stack:** Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS · SQLite (`better-sqlite3`). No external database or Docker required.

## See it

| Dashboard | Back-test |
| --- | --- |
| ![Dashboard](docs/screenshots/01-dashboard.png) | ![Back-test](docs/screenshots/03-backtest.png) |

| Inbox | Mobile dashboard |
| --- | --- |
| ![Inbox](docs/screenshots/04-inbox.png) | ![Mobile dashboard](docs/screenshots/02-dashboard-mobile.png) |

## What it does

- **Plan Readiness Score** — expected share of a month's planned value that will be built inside that month, using only facts dated on or before a chosen date.
- **Day strip** — score, value at risk, builds and ready builds for each day of the month.
- **Blockers and chase list** — the main procurement problems, ranked by the value they unlock if fixed, with owner, vendor, PO and affected builds.
- **What-if** — try extra stock, a new promised date, or a new date for a whole PO, and see the score and value-at-risk change.
- **Back-test** — replay past months against what was actually built, with reconciliation and plain-language notes.
- **Value-chain inbox** — 518 open supplier/procurement problems with filters, search, owners and suggested actions.

## Architecture

```mermaid
flowchart LR
  CSVs[CSV source files<br/>not committed]
  DB[(SQLite<br/>var/destila.sqlite)]
  Engine[Deterministic scoring engine<br/>src/lib/score.ts]
  Pages[Pages: / /backtest /inbox]
  API[API routes:<br/>/api/score /api/backtest<br/>/api/whatif /api/inbox]
  UI[React screens<br/>month switch, what-if, drill-down]

  CSVs -->|seed on first run / data change| DB
  DB --> Engine
  Engine --> Pages
  Engine --> API
  API --> UI
  Pages --> UI
```

The scoring engine is a pure function of the data and the chosen date. SQLite is a local seed/cache; the CSVs are the source of truth. Pages render on the server, and interactive controls call the same APIs.

## System design

**Goals:** an explainable number, point-in-time correctness, one-command startup, an honest back-test, and a small set of documented parameters.

**Data flow:** CSV files → SQLite seed → dataset and lookup indexes → score → page or JSON API. The database re-seeds when the source CSVs change.

**Scoring:** for a month and as-of date `D`, the score is `Σ(value × readiness) / Σ(value)`, where `value = unit_price × planned_qty`. Each build is only as ready as its weakest part: build readiness is `0.7 × worst part + 0.3 × average part`, floored by units already built. The score is value-weighted, not unit-weighted.

| Parameter | Value | What it does |
| --- | ---: | --- |
| `bottleneckWeight` | `0.7` | Weight of the weakest part (the rest is the average) |
| `pendingBomPenalty` | `0.5` | Halves readiness when a BOM is not approved |
| `noPoPenalty` | `0.5` | Halves readiness when a part is short with no PO and no QC-pending stock |
| `latePromiseConfidence` | `0.5` | Confidence that a late promised delivery still arrives in time |
| `inTimePromiseConfidence` | `0.9` | Confidence that an on-time promise arrives in time |
| `qcPendingConfidence` | `0.7` | Confidence that stock in quality check clears |
| `minReliability` | `0.5` | Floor for supplier reliability |

Supplier defaults to `0.75` when there is no receipt history. Statuses: `ready` at 0.9+, `at_risk` at 0.6+, otherwise `blocked`. The top 15 blockers are ranked by the value unlocked if fixed.

**Back-test:** the predicted score uses only data dated on or before the as-of date. The actual is the share of the month's plan value actually built inside the month, capped per order-product and spread oldest-first. The gap is `actual − predicted`. Output is reconciled as on-plan + overbuild + backlog/off-plan; December is marked in progress at the 15th.

**Operations:** SQLite is a local file; the app runs on any Node host with a writable disk. It is not intended for serverless/edge runtimes. The engine is replaceable: swapping in Postgres means changing the database layer, not the scoring code.

## Pages and API

| Route / endpoint | What it does |
| --- | --- |
| `/` | Month dashboard: score, day strip, blockers, chase list, drill-down, what-if |
| `/backtest` | Predicted vs actual, per-order-product gaps, day chart, reconciliation, notes |
| `/inbox` | 518 open problems, filter/search/group by stage, severity, owner or customer |
| `GET /api/score?month=&asOf=` | Full score, plan/expected/value, builds, top blockers |
| `GET /api/backtest?month=&asOf=` | Predicted vs actual, reconciliation, per-build gaps, notes |
| `POST /api/whatif` | Apply extra stock or new PO dates and compare baseline vs scenario |
| `GET /api/inbox?stage=&severity=&owner=&customer=&q=` | Filtered inbox rows plus counts and value at risk |

Defaults: dashboard `2026-12` as-of `2026-12-15`; back-test `2026-11` as-of `2026-11-01`. `2027-01` is a draft plan.

## Run locally

Requires Node.js 20+ and the assignment data pack. No Docker or external database.

```powershell
.\start.ps1
```

This seeds SQLite on first run and serves **http://localhost:3000**. Without the data pack it exits with a data-pack message.

Manual:

```powershell
npm install --legacy-peer-deps
npm run dev        # http://localhost:3000
npm run build
npm test           # 27 tests
npx tsc --noEmit
```

The CSVs are not committed. Copy them from the assignment pack into `src\data\tables\` (14 files) and `src\data\bonus\value_chain_inbox.csv`, then run `.\start.ps1`.

## Verification

- `npx tsc --noEmit` — clean.
- `npx vitest run` — 27/27 pass (4 CSV + 23 score/engine).
- `npm run build` — Next.js 15.5.31 succeeds.
- Data audit — 15/15 assertions pass, including production reconciliation and leakage checks.
- Production API smoke — score, back-test and inbox return 200; what-if POST returns 200.

## Back-test result

November 2026, as of 2026-11-01 (inclusive):

| Measure | Value |
| --- | ---: |
| Predicted | **48.239878701877664%** |
| Actual | **51.2824283489073%** |
| Gap | **+3.042549647029641 pts** |
| Plan units | 21,800 |
| Built in-month for November | 11,770 |
| Total output in November | 14,670 |
| Output finishing earlier months' orders | 3,850 |
| November plan built after month end | 1,170 |

Production reconciliation: `14,670 = 11,770 credited on-plan + 420 overbuild + 2,480 backlog/off-plan`.

Supplementary: October 2026 (cold start, first snapshot 2026-10-05) predicted 1.074% vs actual 39.816% (+38.742); December 2026 at 2026-12-15 predicted 51.039% vs 13.681% actual (−37.357), marked in progress. October planned/built value was ₹14.65 Cr / ₹5.83 Cr; December was ₹23.68 Cr / ₹3.24 Cr.

A strict `< as-of` cut-off would use 2026-10-31 and predict 47.91% for 1 November (gap +3.37). The submission uses the inclusive convention to match the assignment template. The engine is deterministic either way.

## Data

15 CSV files (14 operational tables plus the bonus inbox) are loaded from `src/data/tables/` and `src/data/bonus/`; they are not committed. The database is seeded from them and re-seeds when they change.

Key counts: 132 sales orders, 281 order lines, 825 plan lines, 325 actual rows (28,770 units), 90 products, 285 BOM lines, 1,558 POs, 2,164 PO lines (2,159 unique), 2,196 receipts, 2,172 QC rows, 14,512 inventory rows and 518 inbox rows. The brief's 2,205 receipts / 2,181 QC rows are 9 higher than the CSVs; the app uses the CSVs.

Handling: duplicate PO lines keep the first row (2,164 → 2,159); duplicate actual rows are retained (no line id, 44 extra rows / 3,410 units); unapproved POs are excluded from on-order; blank gate dates fall back to GRN dates; receipts without QC are pending; PO lines with no receipt are outstanding if approved; free-issue consumables use stock with a PO-history guard. Seven invalid December plan lines and 350 late lines stay in the final plan by default.

Production reconciliation:

```
Oct: 8,300 = 8,300 + 0 + 0
Nov: 14,670 = 11,770 + 420 + 2,480
Dec: 5,800 = 3,470 + 170 + 2,160
```

November's 3,850 prior-plan units include 1,370 units on order-products that appear in both October and November plans; the true off-plan count is 2,480 units across 15 jobs.

## Project structure

```
src/
  app/          pages / and /backtest /inbox, plus /api/* routes
  components/   dashboard, score hero, day strip, blockers, chase table, charts, inbox, UI primitives
  lib/          score engine, actions, data access, SQLite/db, CSV loader, types
  data/         14 table CSVs + bonus inbox (not committed)
scripts/        report generation
start.ps1       one-command startup (seeds DB, runs app)
docs/screenshots/  README images
```

## Submission contents

```
00_SUBMISSION.txt        index, links, checklist, verification
01_PARAMETERS.md         scoring method, parameters, limits
02_DATA_NOTES.md         data-quality handling and reconciliation
03_BACKTEST.md           back-test results and leakage notes
04_AI_USAGE.md           tools, prompts, verification log
05_ai_transcripts/       AI chat exports
06_video.mp4             5-minute live walkthrough
07_screenshots/          page screenshots
08_code.zip              52 files / 68 entries: source, configs, tests, README, start.ps1 + 4 preview images
```

The GitHub repo contains the app, configs, tests, `start.ps1`, this README and preview images. It excludes data CSVs, databases, `node_modules`, `.next` and build artifacts. `08_code.zip` is the offline copy of the same code.

## Limitations

- October is a cold start: the first inventory snapshot is 2026-10-05, so there is no stock anchor before 2026-10-01.
- December is partial through 2026-12-15; its back-test is in progress, not final.
- Duplicate actuals are retained (44 extra rows / 3,410 units); the table has no line id.
- Seven invalid December lines and 350 late lines stay in the final plan; there is no exclusion toggle.
- Part arrivals are treated as independent; there is no same-truck/same-vendor correlation.
- No plan-publication or BOM-version history; the plan is treated as known at the start of the month.
- Single factory, no login; no multi-tenant behavior.
- Serverless/edge deployment is not the target because SQLite is a local file and `better-sqlite3` is a native module.

---

*Submitted 20 December 2026. Author: Darshan R.*