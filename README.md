# Destila — Plan Readiness Score

**Full-stack take-home · Darshan R · 20 December 2026**

> How much of this month's plan can we actually build on time — and what one
> thing should we chase first?

Destila turns production plans, purchase orders, receipts, inventory snapshots,
quality checks and sales orders into one explainable, deterministic
**Plan Readiness Score** for any month and any point in time. It also exposes
the procurement problems behind the number in a value-chain inbox.

- **Value-weighted score:** the share of planned rupee value expected to be
  built inside the month, using only facts dated on or before an as-of date.
- **Zero-leakage back-test:** replay Oct / Nov / partial Dec against what was
  actually built, with exact production reconciliation.
- **What-if + chase list:** see how one action (chase a PO, approve a BOM,
  raise a PO) changes the score and unlocks value.
- **Bonus inbox:** 518 open supplier/procurement problems with owners and
  suggested actions.
- **Deterministic and tested:** same inputs always produce the same score;
  27 automated tests pass and the production build is clean.

No public demo is hosted. Run it locally with one command, or watch the
5-minute walkthrough in the submission.

---

## See it

| Dashboard | Back-test |
| --- | --- |
| ![Dashboard](docs/screenshots/01-dashboard.png) | ![Back-test](docs/screenshots/03-backtest.png) |

| Inbox | Mobile dashboard |
| --- | --- |
| ![Inbox](docs/screenshots/04-inbox.png) | ![Mobile dashboard](docs/screenshots/02-dashboard-mobile.png) |

The screenshots are full-page captures from the final production build. The
mobile image is a long scroll; the desktop images are the main view.

---

## Features

- **Plan Readiness Score** — expected share of a month's planned value that
  will be built within that month, computed strictly from the as-of state.
- **Day strip** — score, value at risk, builds and ready builds for every day
  in the plan month.
- **Blockers and chase list** — the top procurement problems, ranked by the
  value they unlock if fixed, with owner, vendor, PO, stage and affected
  builds.
- **Drill-down** — open a build to see its BOM parts, coverage, on-order /
  QC-pending quantities, supplier reliability and the reason for its status.
- **What-if** — simulate extra stock per RM, a new promised date per PO line,
  or a new date for an entire PO; see the score and value-at-risk delta.
- **Zero-leakage back-test** — predicted vs actual for any month, with
  per-order-product gaps, a day-by-day chart, reconciliation and plain-language
  notes for cold start, in-progress months and calibration.
- **Value-chain inbox** — filter, search and group 518 open problems by stage,
  severity, owner or customer; each row carries root cause, value at risk and
  the action/owner.
- **Deterministic engine** — pure functions in `src/lib/score.ts`; no random
  numbers, no current-state columns used as facts.

---

## Architecture

```mermaid
flowchart LR
  subgraph Sources["Source CSVs (not committed)"]
    P[production_plan / actuals]
    PO[purchase_orders / lines]
    R[receipts]
    QC[quality_checks]
    INV[inventory_snapshots]
    SO[sales_orders / lines]
    BOM[bom]
    M[products / customers / vendors / people]
    VX[value_chain_inbox]
  end

  subgraph Store["Local persistence"]
    DB[(SQLite — better-sqlite3<br/>var/destila.sqlite)]
  end

  subgraph App["Next.js 15 App Router"]
    Pages[Pages: / /backtest /inbox<br/>Server Components]
    API[Route handlers:<br/>/api/score /api/backtest<br/>/api/whatif /api/inbox]
    Eng[Scoring engine<br/>src/lib/score.ts<br/>pure, deterministic]
    Data[Data access<br/>src/lib/data.ts + db.ts]
    UI[React 19 client islands<br/>month switch, what-if, drill-down]
  end

  Sources -->|seed on first run / CSV fingerprint| DB
  DB -->|materialise Dataset| Data
  Data --> Eng
  Eng --> API
  Eng --> Pages
  API -->|JSON| UI
  Pages -->|props| UI
```

**Responsibilities**

- **`src/lib/score.ts`** — the whole scoring model: part readiness, build
  readiness, blockers, what-if overrides and the back-test. It only sees a
  plain `Dataset` object; it never reads the database or current-state columns.
- **`src/lib/db.ts`** — seeds SQLite from CSVs in one transaction, de-duplicates
  PO lines by `po_line_id`, and exposes the typed dataset. It also handles the
  CSV size/mtime fingerprint so the DB re-seeds when source data changes.
- **`src/lib/data.ts`** — loads the dataset once per server process and builds
  lookup indexes (products, SOs, POs, receipts, snapshots, BOMs, prices).
- **`src/app`** — server components load data, score, and pass results to client
  islands. API routes run the same pipeline and return JSON.
- **`src/components`** — dashboard, score hero, day strip, blockers, chase table,
  back-test chart/controls, inbox explorer, dialogs/sheet, and small UI primitives.

**Request flow (page)**

1. Browser requests `/?month=2026-12&asOf=2026-12-15`.
2. The server component resolves defaults and calls `loadDataset()`.
3. `scoreMonth()` computes the as-of state and every build/part readiness.
4. `buildChaseList()` converts top blockers into actions with owners.
5. React renders the server-rendered page; client islands handle month switching,
   what-if requests and drill-down dialogs.

**Request flow (API)**

1. Client (or curl) calls `/api/score`, `/api/backtest`, `/api/whatif` or
   `/api/inbox`.
2. The route loads the dataset and calls the same pure function.
3. JSON is returned. The what-if route compares a baseline and an overlaid
   scenario; the inbox route applies filters/search and aggregates counts.

**Why this shape:** the scoring rules are testable without a browser or database,
the database is replaceable, and the UI can be server-rendered for fast first
paint while interactive actions stay client-side.

---

## System design

### Design goals

1. **Explainable number.** Every build shows its bottleneck part, coverage,
   incoming supply, reliability and reason. The score is a value-weighted mean,
   not a black-box model.
2. **Point-in-time correctness.** The engine treats facts as immutable and
   reads only rows dated on or before `D`. It does not use `qty_received` or a
   mutable "status" as if it were a fact.
3. **One command.** Next.js + SQLite means no Docker, no external database and
   no Python service.
4. **Honest back-test.** The predicted score is computed with the same code path
   as production, with data after `D` excluded. The actual is computed separately
   from production actuals, capped per order-product and spread oldest-first.
5. **Small, tunable parameters.** Seven documented parameters, none fitted to the
   November actuals.

### Non-goals / trade-offs

- **No Monte Carlo simulation.** Earlier design docs describe a seeded arrival
  simulation; it was dropped because it produced a conservative joint minimum,
  was harder to explain, and the deterministic 70/30 model predicted November
  within 3.04 points. The final code does not use it.
- **No Python/FastAPI/numpy/Postgres in the runtime.** Next.js + TypeScript +
  SQLite was chosen for one language, one-command startup and a simple local
  store. Swapping to Postgres means replacing `src/lib/db.ts` (driver + seed),
  not the engine.
- **No same-truck/same-vendor correlation.** Parts are treated as independent
  arrivals. A joint-delivery constraint would lower readiness for correlated
  shortages; the data does not support a reliable correlation model.
- **No approval-wait delay predictor.** Unapproved POs are treated as no supply
  and surfaced as a `PO awaiting approval` blocker. This is simpler and more
  visible than modelling waiting time.
- **No split-delivery / QC-lag simulation.** Receipts are cumulative; QC-pending
  qty receives the `qcPendingConfidence` weight. This avoids inventing
  distribution shapes the data does not support.
- **No auth/multi-tenancy.** The dataset is a single factory; the app is a
  read-only analytical tool with local actions.

### Runtime and deployment

- **Runtime:** Node.js 20+ (developed on 22.23.1), Next.js 15.5.31, React 19,
  TypeScript 5.6.3.
- **Store:** SQLite file at `var/destila.sqlite` (gitignored). The DB is a local
  cache; the CSVs in `src/data/` are the source of truth. The DB re-seeds when
  the CSV fingerprint changes.
- **Caching:** `loadDataset()` memoises the dataset per server process. Routes
  are `force-dynamic` so query parameters are never baked into a static page.
- **Deployment:** any Node host with a writable local disk works
  (`npm run build` then `npm start`). SQLite and `better-sqlite3` are a local
  file/native-module combination, so serverless/edge runtimes that provide only
  read-only temporary files are not a good fit. For multi-instance production,
  move the store to Postgres and keep the engine unchanged; add a shared cache
  if load grows.
- **Backups:** the SQLite file is disposable and rebuildable from the CSVs. The
  CSVs and the assignment data pack are the source of truth.

### Data pipeline

```
CSV files (source of truth)
   │  read + normalise
   ▼
SQLite tables (one transaction on seed / fingerprint change)
   │  loadDataset()
   ▼
Dataset object + indexes
   │  scoreMonth() / backtest() / scoreMonth(with overrides)
   ▼
JSON or server-rendered React
```

Ingestion rules that matter:

- **PO lines:** keep the first row per `po_line_id`. 5 exact duplicate rows
  (2,164 → 2,159) are dropped so quantities/prices are not doubled.
- **Production actuals:** no deduplication. 44 extra exact rows (29 groups,
  3,410 units) are retained because the table has no line id and the audit
  reconciles all rows. This is the main open data-owner question.
- **Blank `approved_at`:** stays null (unapproved); unapproved POs are not
  on-order.
- **Blank `gate_date`:** falls back to `grn_date` for arrival/reliability.
- **Blank `so_id`:** means free stock (untagged inventory).
- **Numeric blanks:** become 0 by column semantics.
- **Bonus inbox:** loaded separately and not joined into the scoring engine.

### Scoring pipeline (as-of)

For a month `M` and as-of date `D`:

1. **Plan lines:** `plan_status = "final"` for months through 2026-12; the
   2027-01 draft uses `planStatus = "all"`.
2. **Value:** `value_i = unit_price_i × planned_qty_i`. Unit price is the
   sales-order price for that SO + FG, or the FG median order price when the SO
   has no line (one December case: `SO-128` / `CH-60-BB`).
3. **As-of state:** latest inventory snapshot `<= D`; receipts `<= D`; QC
   `checked_at <= D`; POs created/approved `<= D`; actuals `build_date <= D`.
4. **Part readiness:** stock coverage + expected incoming (in-time promises at
   0.9, late promises at 0.5, QC-pending at 0.7), scaled by vendor reliability
   (default 0.75, floor 0.5). Pending BOM or no supply path halves readiness.
   Free-issue consumables are readiness 1.
5. **Build readiness:** `0.7 × min(part readiness) + 0.3 × mean(part readiness)`,
   floored by `already_built / planned_qty`, clamped to `[0, 1]`.
6. **Month score:** `Σ(value_i × readiness_i) / Σ(value_i)`.
7. **Blockers:** for each unfinished build/short part, compute the gain if that
   part were fully covered; aggregate by `rm_code | stage | po_id` and take the
   top 15 by `gain_if_fixed`.
8. **What-if:** apply overlays (extra stock, PO dates) and rerun the same pure
   function; the dataset is never mutated.

### Back-test pipeline

1. **Predicted:** `scoreMonth(ds, { asOf: D, month: M })`, using only data `<= D`.
   The plan for `M` is the target, treated as known at the start of the month
   (assumption A1).
2. **Actual:** group actuals by SO + FG, cap each key's in-month output at its
   plan quantity for `M`, spread oldest-first across that key's plan lines, and
   value at the same unit prices.
3. **Gap:** `actual − predicted`; positive means the month beat the prediction.
4. **Reconciliation:** split output in the month into credited on-plan, overbuild,
   backlog/off-plan and output finishing earlier months' orders. Slipped work is
   plan output built after month end (only reported when the month is complete).
5. **Notes:** generated from the same numbers (cold start, in-progress,
   calibration, total output, prior-plan output, slipped work), not hardcoded.

### Failure modes and edge cases

- **Cold start:** the first inventory snapshot is 2026-10-05, so October has no
  stock anchor before 2026-10-01. The back-test reports this explicitly instead
  of pretending the plan was 1% ready.
- **In-progress month:** December at 2026-12-15 has a full-month prediction but
  only partial actuals; the API sets `in_progress: true` and the UI labels it.
- **Invalid plan lines:** 7 December lines are invalid (`PL-00819`–`PL-00822`
  with no SO line; `PL-00823`–`PL-00825` for cancelled `SO-113`). They stay in
  the final plan denominator, with a median-price fallback for `SO-128`.
- **Cancelled SO:** `SO-113` remains planned and flagged; cancellation is not a
  plan-status change.
- **Late plan lines:** 350 lines are after the customer due date; due date is
  commercial urgency, not material availability, so they stay in scope.
- **Over-receipt:** 2 PO lines were over-received at the 1 Nov cut-off; receipt
  qty is capped at line level.
- **Missing QC:** 24 receipts have no QC row; post-snapshot receipts without QC
  are pending, not usable stock.
- **Duplicate actuals:** retained as separate builds; the audit defines the
  reconciliation on all rows.

### Performance and scale

- The engine is pure and works on in-memory arrays; typical runs cover 825 plan
  lines, 2,159 PO lines and 14,512 snapshot rows without a database query per
  calculation.
- `loadDataset()` caches the parsed dataset per process; repeated page/API calls
  avoid re-reading CSVs.
- For a larger factory, the natural next steps are indexed SQL queries instead
  of full-table arrays, a shared cache, and moving the SQLite file to a managed
  store. The engine's `Dataset` interface is the seam.

---

## Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| Framework | Next.js 15.5.31 (App Router) | Server components, route handlers, one language |
| UI | React 19 + TypeScript 5.6.3 | Type-safe scoring/UI contract |
| Styling | Tailwind CSS 3.4.11 + custom tokens | Consistent design system, dark mode |
| Persistence | SQLite via `better-sqlite3` 11.0.0 | Local, zero-config, transactional seed |
| UI primitives | Radix Dialog, Lucide icons, `clsx`/`tailwind-merge` | Accessible dialogs/sheet, small icons |
| Tests | Vitest 2.0.5 + `vite-node` | Fast unit/CSV tests without a browser |
| Charts | Custom SVG/canvas components | Back-test day chart and gaps, no heavy chart library |

---

## Scoring engine

For a plan month `M` and as-of date `D`:

```
score = Σ (value_i × readiness_i) / Σ value_i
value_i = unit_price_i × planned_qty_i
```

`readiness_i` is the expected share of plan line `i` built inside the month. The
score is **value-weighted**, not unit-weighted. `expected_units` is shown for
intuition but is not the score.

### Part and build readiness

For a part with `need = qty_per_fg × planned_qty`:

```
onHand   = order-held stock + pro-rata share of free stock
coverage = min(1, onHand / need)
shortfall = max(0, need - onHand)
```

If `shortfall == 0`, part readiness is `1`. Otherwise the shortfall is split into
in-time on-order qty, late on-order qty and QC-pending qty:

```
incoming = (inTimeQty / shortfall) × rel × 0.9
         + (lateQty  / shortfall) × rel × 0.5
         + (qcQty    / shortfall) × 0.7

readiness = coverage + (1 - coverage) × min(1, incoming)
```

If there is no PO and no QC stock, readiness is multiplied by `0.5`; if the BOM
is not approved, it is also multiplied by `0.5`. Free-issue consumables are `1`.

```
buildReadiness = 0.7 × min(part readiness) + 0.3 × mean(part readiness)
buildReadiness = max(buildReadiness, alreadyBuilt / plannedQty)  // if built > 0
buildReadiness = clamp(buildReadiness, 0, 1)
```

Status labels: `done` when built >= planned; `partial` when built > 0;
`ready` when readiness >= 0.9; `at_risk` when readiness >= 0.6; otherwise
`blocked`.

### Parameters

All parameters live in `DEFAULT_PARAMS` in `src/lib/score.ts`. None were fitted
to the November actuals.

| Parameter | Value | Meaning |
| --- | ---: | --- |
| `bottleneckWeight` | `0.7` | Weight of the worst part; the remaining `0.3` is the average part |
| `pendingBomPenalty` | `0.5` | Readiness multiplier when the BOM is not approved |
| `noPoPenalty` | `0.5` | Readiness multiplier when short, with no PO and no QC-pending qty |
| `latePromiseConfidence` | `0.5` | Confidence that an on-order part promised after the build date still arrives in time |
| `inTimePromiseConfidence` | `0.9` | Confidence that an on-time promise arrives in time |
| `qcPendingConfidence` | `0.7` | Confidence that stock in incoming QC clears and is usable |
| `minReliability` | `0.5` | Floor for supplier reliability |

Supporting constants: supplier reliability default `0.75` when there is no
receipt history; free-issue detection requires stock, no PO as of `D`, and some
PO history; price fallback is the FG median order price; already-built floor is
`max(score, alreadyBuilt / plannedQty)`; blockers are the top 15 by
`gain_if_fixed`.

### Example (December 2026, as-of 2026-12-15)

- Score: **51.03895088813245%**
- Planned units: **25,250**; expected units: **11,906.786659919015**
- Planned value: **₹236,751,821.50**; value at risk: **₹115,916,175.59785599**
- Builds: **238 total / 41 ready**; top blockers: **15**

The engine contains no randomness — identical inputs yield identical outputs.

---

## Data

15 CSV files (14 operational tables plus the bonus inbox) are loaded from
`src/data/tables/` and `src/data/bonus/`. They are **not committed** (large,
messy, excluded by `.gitignore`). The evaluator supplies the assignment pack;
copy the CSVs into those folders, then run `.\start.ps1`.

### Verified counts

| File | Rows | Notes |
| --- | ---: | --- |
| `sales_orders.csv` | 132 | |
| `sales_order_lines.csv` | 281 | |
| `production_plan.csv` | 825 | Oct final 154, Nov final 208, Dec final 238, Jan draft 225 |
| `production_actuals.csv` | 325 | 28,770 units; 44 extra exact duplicate rows (29 groups) retained |
| `products.csv` | 90 | |
| `bom.csv` | 285 | |
| `purchase_orders.csv` | 1,558 | 65 POs have no `approved_at` |
| `purchase_order_lines.csv` | 2,164 | 5 exact duplicates → 2,159 unique after seed |
| `receipts.csv` | 2,196 | brief says 2,205; 346 missing `gate_date`; 24 without QC |
| `quality_checks.csv` | 2,172 | brief says 2,181; every QC row matches a receipt |
| `inventory_snapshots.csv` | 14,512 | 12 dates, 2026-10-05 through 2026-12-15 |
| `customers.csv` / `vendors.csv` / `people.csv` | 7 / 32 / 18 | |
| `value_chain_inbox.csv` (bonus) | 518 | one row per part per product per order |

Other loaded counts: 132 sales orders, 281 sales-order lines, 825 plan lines,
325 actual rows, 90 products, 285 BOM lines, 1,558 POs, 2,159 unique PO lines,
2,196 receipts, 2,172 QC rows, 14,512 snapshot rows, 518 inbox rows.

### Data-quality handling

- **Duplicate PO lines:** keep the first `po_line_id`; do not double-order or
  double-price.
- **Duplicate actuals:** retained as separate builds; the table has no line id.
  If the data owner confirms they are true duplicates, 3,410 units should be
  removed. This is the main open question.
- **Unapproved POs:** excluded from on-order; if a PO exists for the SO/part,
  the part becomes a `PO awaiting approval` blocker with the buyer as owner.
- **Promised before approval:** the promise is preserved as a fact, but supply is
  not counted before approval.
- **Missing gate dates:** use `grn_date` for arrival/reliability.
- **Receipts without QC:** pending QC, not passed; pre-snapshot receipts are
  reflected in the snapshot as recorded.
- **PO lines with no receipt:** outstanding/on-order if approved, otherwise not
  on order; never assumed received.
- **Free-issue consumables:** an RM never on a PO as of `D` with stock is treated
  as replenished in stores, guarded by a PO-history requirement.
- **Invalid/late plan lines:** retained in the final plan denominator; due date
  is commercial urgency, not material availability.
- **No silent drops:** the engine logs/handles issues explicitly through score
  reasons, blockers and the inbox. There is no separate data-quality screen.

### Reconciliation and validation

Production identity (all rows, as built):

```
raw_total_built = credited_on_plan + overbuild + backlog_or_unplanned
```

- October: `8,300 = 8,300 + 0 + 0`
- November: `14,670 = 11,770 + 420 + 2,480`
- December: `5,800 = 3,470 + 170 + 2,160`

November job split: 12,190 units on jobs with a November plan line =
11,770 credited + 420 overbuild (`SO-128`/`CH-75-AB` +200, `SO-139`/`IC-2000-B`
+220). 2,480 units were built on jobs with no November plan line (15 off-plan
jobs, all in the October plan). The app's `prior_plan_units = 3,850` also
includes 1,370 units on order-products that appear in both October and November
plans — carryover, not additional off-plan work. The two numbers are different
definitions, not a contradiction.

Snapshot anchoring: predicting the next snapshot from the prior snapshot plus
events beats events-only reconstruction on every tested date (mean exact match
98.9% vs 94.7%; mean MAE 4.11 vs 18.83 units across 10 dated comparisons). This
is why the engine anchors to the latest prior snapshot and only adds
post-snapshot, QC-passed receipts.

The separate audit in the submission workspace (`10/audit_checks.py`, not part
of the app repo; 15/15 assertions) includes leakage checks: deleting every
record dated >= 1 Nov leaves stock unchanged, and garbling received/qty/status
leaves stock unchanged.

---

## Pages and API

### Pages

| Route | What it shows |
| --- | --- |
| `/` | Month dashboard: score, day strip, top blockers, chase list, drill-down, what-if. Query params: `month`, `asOf`. |
| `/backtest` | Predicted vs actual for a month as of a past date, per-order-product gaps, day chart, reconciliation and notes. Query params: `month`, `asOf`. |
| `/inbox` | Bonus value-chain inbox: 518 open problems, filter/search/group by stage, severity, owner or customer. |

Defaults: dashboard `2026-12` as-of `2026-12-15`; backtest `2026-11` as-of
`2026-11-01`. `2027-01` is a draft plan, so the dashboard reads
`planStatus: "all"` for it.

### API

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/score?month=&asOf=` | GET | Readiness score, plan/expected/value, builds, top blockers |
| `/api/backtest?month=&asOf=` | GET | Predicted vs actual, reconciliation, per-build gaps, notes |
| `/api/whatif` | POST | Impact of a candidate action (extra stock or new PO dates) |
| `/api/inbox?stage=&severity=&owner=&customer=&q=` | GET | Filtered value-chain rows plus counts and value at risk |

`/api/score` returns the full `MonthScore` plus `params`:
`month`, `as_of`, `score`, `planned_units`, `expected_units`, `value_total`,
`value_at_risk`, `builds_total`, `builds_ready`, `by_day`, `top_blockers`,
`builds`.

`/api/backtest` returns `predicted_score`, `actual_score`, `gap`,
`observed_through`, `in_progress`, `planned_value`, `predicted_value`,
`actual_value`, `plan_units`, `built_in_month_units`, `total_output_units`,
`total_output_value`, `prior_plan_units`, `prior_plan_value`, `slipped_units`,
`slipped_value`, `builds`, `by_day` and `notes`.

`/api/whatif` accepts a JSON body:

```json
{
  "month": "2026-12",
  "asOf": "2026-12-15",
  "extraOnHand": { "RM-CODE": 100 },
  "poDates": { "PO-LINE-ID": "2026-12-20" },
  "poDatesByPo": { "PO-ID": "2026-12-20" }
}
```

It returns baseline and scenario scores/value at risk/build-ready counts, the
deltas, and the scenario's `by_day`.

`/api/inbox` returns `total`, `filtered`, `value_at_risk`, `counts` by
stage/severity/owner/customer, and the filtered `rows`.

Examples:

```powershell
curl "http://localhost:3000/api/score?month=2026-12&asOf=2026-12-15"
curl "http://localhost:3000/api/backtest?month=2026-11&asOf=2026-11-01"
curl -X POST "http://localhost:3000/api/whatif" -H "Content-Type: application/json" -d '{}'
curl "http://localhost:3000/api/inbox?stage=Procurement&q=delay"
```

The what-if route is a POST; an empty body is a no-op baseline.

---

## Running locally

Prerequisites: Node.js 20+ (developed on 22.23.1), npm, and the assignment data
pack. No Docker or external database is required.

```powershell
# from the project folder
.\start.ps1
```

`start.ps1` checks for `node_modules` and the data pack, seeds SQLite on first
run, and serves **http://localhost:3000**. If you run it standalone without the
data pack, it exits with a data-pack message instead of failing obscurely.

Manual run:

```powershell
npm install --legacy-peer-deps
npm run dev        # http://localhost:3000
npm run build      # production build
npm test           # 27 tests
npx tsc --noEmit   # typecheck
```

Data setup (the CSVs are intentionally not in the repo):

```
src\data\tables\              (14 csv files)
src\data\bonus\value_chain_inbox.csv   (bonus 518 rows)
```

The DB re-seeds automatically when the CSV files change (size/mtime fingerprint
in the `meta` table).

### Default views

- Dashboard: **2026-12**, as-of **2026-12-15**.
- Back-test: **2026-11**, as-of **2026-11-01**.
- `2027-01` is a draft plan; the dashboard uses `planStatus: "all"` for it.

---

## Tests and verification

```powershell
npx tsc --noEmit     # typecheck clean
npm test             # 27 tests: 4 CSV + 23 score/engine
npm run build        # Next.js production build
```

The 27 tests cover CSV parsing and the scoring engine: readiness maths,
bottleneck ranking, free-issue consumables, as-of-aware POs, price fallback,
back-test including in-progress and cold-start cases.

Verified on the final build:

- `npx tsc --noEmit` — clean.
- `npx vitest run` — 27/27 pass.
- `npm run build` — Next.js 15.5.31 succeeds (static pages + dynamic APIs).
- Production API smoke: `/api/score`, `/api/backtest`, `/api/inbox` return 200;
  `/api/whatif` POST returns 200.
- Data audit (submission workspace, not app repo): `10/audit_checks.py` —
  15/15 assertions pass, including production reconciliation and
  leakage/T2/T3 checks.

---

## Back-test results

Primary result: **November 2026, as of 2026-11-01** (inclusive as-of).

| Measure | Value |
| --- | ---: |
| Predicted score | **48.239878701877664%** |
| Actual score (value-weighted, in-month) | **51.2824283489073%** |
| Gap (actual − predicted) | **+3.042549647029641 pts** |
| Planned value | ₹17,62,23,935 |
| Predicted value | ₹8,50,10,212 |
| Actual value | ₹9,03,71,913 |
| Plan units | 21,800 |
| Built in-month for the November plan | 11,770 |
| Total output in November (all work) | 14,670 |
| Output finishing earlier months' orders | 3,850 units (₹3.69 Cr) |
| November plan built after 2026-11-30 (so far) | 1,170 units (₹72.9 L) |
| Data observed through | 2026-12-15 |
| Month complete? | Yes |

**Production reconciliation:** `14,670 = 11,770 credited on-plan + 420
overbuild + 2,480 backlog/off-plan`.

The 420 overbuild is `SO-128` / `CH-75-AB` (+200) and `SO-139` / `IC-2000-B`
(+220). The 2,480 backlog is 15 off-plan November jobs, all in the October plan.
The 3,850 prior-plan figure is the app's SO + FG-level flag: 2,480 units on keys
with no November plan line + 1,370 units on keys that also have a November line
but an earlier plan month. The audit's job-level off-plan count is 2,480; the
extra 1,370 is carryover on order-products that appear in both plans.

Supplementary runs:

| Month | As-of | Predicted | Actual | Gap | Note |
| --- | --- | ---: | ---: | ---: | --- |
| October 2026 | 2026-10-01 | 1.074188301575057% | 39.816448034166424% | +38.742259732591366 | Cold start: first snapshot is 2026-10-05 |
| November 2026 | 2026-11-01 | 48.239878701877664% | 51.2824283489073% | +3.042549647029641 | Primary result; well calibrated |
| December 2026 | 2026-12-15 | 51.03895088813245% | 13.681457018906187% | −37.357493869226266 | In progress; partial actuals |

October planned/built value: ₹14,65,35,396 / ₹5,83,45,190; plan units 17,050;
built 8,300; total output 8,300; prior-plan output 0; slipped after
2026-10-31: 4,490 units (₹4.78 Cr).

December planned/actual value: ₹23,67,51,822 / ₹3,23,91,099; plan units 25,250;
built 3,470; total output 5,800; prior-plan output 3,770; slipped after
2026-12-31: 0 (month not complete).

The as-of date is inclusive: events dated `D` are available. A strict `< D`
cut-off would use 2026-10-31 for the 1 Nov score and predict 47.91%, a 0.33-point
difference (gap +3.37). The submission uses the inclusive convention to match
the assignment template's expected result. The engine is deterministic either
way; an exclusive mode can be added by passing the previous day.

---

## Project structure

```
src/
  app/
    page.tsx                 dashboard (server component)
    backtest/page.tsx        back-test page
    inbox/page.tsx           inbox page
    api/score/route.ts       GET /api/score
    api/backtest/route.ts    GET /api/backtest
    api/whatif/route.ts      POST /api/whatif
    api/inbox/route.ts       GET /api/inbox
  components/
    month-dashboard.tsx      dashboard composition
    score-hero.tsx           score/headline/ledger
    day-strip.tsx            daily score strip
    blocker-list.tsx         top blockers
    chase-table.tsx          chase list/actions
    drilldown-sheet.tsx      build/part detail
    whatif-dialog.tsx        what-if controls
    backtest-chart.tsx       day chart
    backtest-controls.tsx    month/as-of controls
    inbox-explorer.tsx       inbox filters/table
    month-switcher.tsx       month navigation
    number-ticker.tsx        animated numbers
    mobile-nav.tsx           mobile navigation
    sidebar.tsx              navigation
    app-shell.tsx            layout shell
    ui/dialog.tsx, ui/sheet.tsx
  lib/
    score.ts                 pure scoring/backtest engine
    actions.ts               blocker -> action/owner mapping
    data.ts                  dataset loading/indexes
    db.ts                    SQLite seed/schema/dedupe
    csv.ts                   CSV parsing
    types.ts                 domain types
    format.ts                number/date/INR formatting
    utils.ts                  classname helpers
    csv.test.ts              CSV parsing tests
    score.test.ts            scoring/backtest tests
  data/
    tables/                  14 CSVs (not committed)
    bonus/value_chain_inbox.csv  (not committed)
docs/
  screenshots/               README images (optimized copies of 07_screenshots)
scripts/
  report.ts                  report generation
start.ps1                    one-command startup (seeds DB, runs app)
```

---

## Submission contents

The submission folder contains:

```
00_SUBMISSION.txt        index, links, checklist, verification, constraints
01_PARAMETERS.md         scoring meaning, parameters, iterations, limitations
02_DATA_NOTES.md         data-quality handling and reconciliation
03_BACKTEST.md           zero-leakage back-test results
04_AI_USAGE.md           tools, prompts, one AI mistake, verification log
05_ai_transcripts/       detailed Kilo export + raw Kilo/OpenCode exports
06_video.mp4             5-minute live walkthrough (zoom, voiceover, captions)
07_screenshots/          PNG captures (desktop + mobile, all pages)
08_code.zip              app source/configs/tests/README/start.ps1 + 4 preview images
                         (52 files / 68 zip entries; excludes data CSVs,
                         node_modules/.next/var, databases)
```

The GitHub repository is the code side of the same submission. It contains the
app, configs, tests, `start.ps1` and this README; it does **not** contain the
data CSVs, the database, `node_modules`, `.next`, or build artifacts. `08_code.zip`
is the offline copy of that code.

---

## Limitations and assumptions

- **One inventory snapshot per RM; first is 2026-10-05.** October is a cold start
  with no stock anchor before 2026-10-01.
- **Part arrivals are independent.** No same-truck/same-vendor correlation.
- **Promised dates are taken as given.** There is no promised-date revision
  history.
- **No BOM version history.** Current BOM rows are used.
- **Free-issue detection is heuristic.** A genuinely new stocked part with no PO
  could be misclassified, though the PO-history guard reduces this.
- **Invalid/late plan lines are retained.** 7 invalid December lines and 350
  late lines stay in the final plan by default; there is no exclusion toggle.
- **December is partial** through 2026-12-15; its back-test is in progress, not
  final.
- **Duplicate actuals are retained.** 44 extra exact rows / 3,410 units; the
  table has no line id. Data-owner decision needed.
- **Brief/CSV mismatch:** the brief says 2,205 receipts / 2,181 QC rows; the CSVs
  have 2,196 / 2,172 (9 fewer each). The app uses the CSVs.
- **No plan-publication or BOM-version history.** The engine assumes the plan is
  known at the start of the month and uses current BOM rows.
- **Single-factory, no-login dataset.** No multi-tenant or auth behavior.
- **Serverless/edge deployment is not the target.** SQLite is a local file and
  `better-sqlite3` is a native module; use a Node host with a writable disk.

---

## Notes

- Built with AI assistance for implementation, analysis and media. The submission's
  `04_AI_USAGE.md` and `05_ai_transcripts/` document the tools, prompts, one
  corrected AI mistake, verification log and raw exports.
- The design docs that describe a Python/FastAPI/numpy/Monte Carlo version are
  archived and are not the implementation. The code is Next.js + TypeScript +
  SQLite, with a deterministic engine.
- The app is intentionally read-only with respect to source data: what-if changes
  are in-memory overlays, never writes to the dataset.

---

*Submitted 20 December 2026. Author: Darshan R.*