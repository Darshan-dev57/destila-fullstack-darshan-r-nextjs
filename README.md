# Destila — Plan Readiness Score (Full Stack take-home)

An explainable, strictly point-in-time **Plan Readiness Score** for a factory
month: *"How much of this month's plan can we actually build on time?"* and
*"What one thing should we chase first?"*

Built with **Next.js 15 (App Router) + React 19 + TypeScript + Tailwind**, a
SQLite persistence layer (`better-sqlite3`) seeded from the 15 source CSVs on
first run, and a deterministic scoring engine in `src/lib/score.ts`.

## Run it (one command)

Windows (PowerShell):

```
.\start.ps1
```

The script checks for `node_modules` and for the data pack, then starts the app
at **http://localhost:3000**. On first request the SQLite database
(`var/destila.sqlite`) is created and seeded from `src/data/tables/*.csv` and
`src/data/bonus/value_chain_inbox.csv`.

If you are on another machine or want to run manually:

```
npm install --legacy-peer-deps
npm run dev        # http://localhost:3000
```

## Where the data comes from

The 15 source CSVs and the bonus `value_chain_inbox.csv` are **not** committed
(they are large, messy, and excluded by `.gitignore`). Before running, copy
them from the assignment pack into:

```
src\data\tables\            (14 csv files)
src\data\bonus\value_chain_inbox.csv   (bonus 518 rows)
```

The DB re-seeds automatically when the CSV files change (size/mtime fingerprint
in the `meta` table).

## Default view

- Month **2026-12**, as-of **2026-12-15**.
- **2027-01** is a draft plan, so the app reads `planStatus: "all"` for it.
- Back-test defaults to **2026-11 as-of 2026-11-01**.

## Pages

| Route        | What it shows                                                        |
| ------------ | -------------------------------------------------------------------- |
| `/`          | Month dashboard: score, day strip, top blockers, chase list, drill-down, what-if |
| `/backtest`  | Score as of 1 Nov vs November actuals, per-build gaps, day chart     |
| `/inbox`     | Bonus Value Chain Inbox: 518 open problems, filter/search/group by   |

API: `/api/score`, `/api/backtest`, `/api/whatif`, `/api/inbox`.

## Tests

```
npm test
```

27 tests: CSV parsing plus 23 score/engine tests (readiness maths, bottleneck
ranking, free-issue consumables, as-of-aware POs, price fallback, back-test
incl. in-progress and cold-start cases).

## What it is not

No database migrations/repository abstraction are exposed yet; SQLite is the
default and the engine only ever sees the plain `Dataset` object, so swapping to
Postgres means replacing `src/lib/db.ts` (driver + seed), not the engine.
Raw data and `var/` are never committed or zipped.