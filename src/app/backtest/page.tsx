import { loadDataset } from "@/lib/data"
import { backtest } from "@/lib/score"
import { BacktestControls } from "@/components/backtest-controls"
import { BacktestChart } from "@/components/backtest-chart"
import { formatDate, formatInr, formatMonth, formatQty } from "@/lib/format"
import { cn } from "@/lib/utils"

export const dynamic = "force-dynamic"

export default async function BacktestPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; asOf?: string }>
}) {
  const sp = await searchParams
  const month = sp.month ?? "2026-11"
  const asOf = sp.asOf ?? `${month}-01`

  const ds = loadDataset()
  const r = backtest(ds, asOf, month)

  const pct = Math.round(r.predicted_score * 100)
  const act = Math.round(r.actual_score * 100)
  const gapPts = Math.round(r.gap * 100)

  const sortedBuilds = [...r.builds].sort(
    (a, b) => Math.abs(b.predicted - b.actual) - Math.abs(a.predicted - a.actual)
  )

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Back-test</h1>
          <p className="max-w-xl text-sm text-muted-foreground">
            Run the score as of a past date using only what was known then, and
            compare it with what the factory actually built.
          </p>
        </div>
        <BacktestControls month={month} asOf={asOf} />
      </header>

      <section className="rounded-2xl border border-border bg-card p-6 shadow-card">
        <div className="grid gap-x-8 gap-y-6 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <div className="text-[11px] font-semibold text-muted-foreground">
              Predicted as of {formatDate(asOf)}
            </div>
            <div className="mt-1.5 font-mono text-5xl font-semibold tracking-tighter tabular-nums text-[#C45C26]">
              {pct}%
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {formatInr(r.predicted_value)} of {formatInr(r.planned_value)} expected on time
            </div>
          </div>

          <div>
            <div className="text-[11px] font-semibold text-muted-foreground">
              {r.in_progress
                ? `Built so far, to ${formatDate(r.observed_through)}`
                : `Actually built in ${formatMonth(month)}`}
            </div>
            <div className="mt-1.5 font-mono text-5xl font-semibold tracking-tighter tabular-nums">
              {act}%
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {formatInr(r.actual_value)} built on time
            </div>
          </div>

          <div className="sm:text-right">
            <div className="text-[11px] font-semibold text-muted-foreground">
              Gap · actual − predicted
            </div>
            <div
              className={cn(
                "mt-1.5 font-mono text-3xl font-semibold tracking-tighter tabular-nums sm:text-4xl",
                r.in_progress
                  ? "text-muted-foreground"
                  : Math.abs(gapPts) <= 5
                  ? "text-[#3D7A3D]"
                  : gapPts > 0
                  ? "text-[#C49426]"
                  : "text-[#B3402E]"
              )}
            >
              {gapPts > 0 ? "+" : ""}
              {gapPts} pts
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {r.in_progress
                ? "month still in progress"
                : `${formatInr(Math.abs(r.gap) * r.planned_value)} ${
                    gapPts > 0 ? "more" : "less"
                  } than predicted`}
            </div>
          </div>
        </div>

        <div className="mt-6 space-y-2 border-t border-border pt-4">
          {r.notes.map((n, i) => (
            <p key={i} className="text-sm leading-relaxed text-foreground/80">
              {n}
            </p>
          ))}
          <p className="pt-1 text-xs leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground/70">
              How the score was blind:
            </span>{" "}
            it only saw POs, approvals, receipts, quality checks and stock
            dated on or before {asOf}. No actuals from the month were used.{" "}
            <span className="font-semibold text-foreground/70">
              How actual is counted:
            </span>{" "}
            units of this month&apos;s final plan built inside the month, valued
            at sales-order price and capped per order and product (the
            record-keeper reports output per order-product, not per daily plan
            line).
          </p>
        </div>
      </section>

      <BacktestChart
        byDay={r.by_day}
        month={month}
        inProgress={r.in_progress}
        observedThrough={r.observed_through}
      />

      <section className="rounded-2xl border border-border bg-card shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              Biggest gaps first
            </h2>
            <p className="text-xs text-muted-foreground">
              {r.builds.length} builds in the {formatMonth(month)} plan ·{" "}
              {formatQty(r.plan_units)} units planned
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-[2px] bg-[#C45C26]" />
              Predicted
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-[2px] bg-[#1A1A1A]" />
              Actual
            </span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/70 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                <th className="px-5 py-2.5">Product</th>
                <th className="px-3 py-2.5">Order</th>
                <th className="px-3 py-2.5">Build date</th>
                <th className="px-3 py-2.5 text-right">Planned</th>
                <th className="px-3 py-2.5 text-right">Built on time</th>
                <th className="px-3 py-2.5 text-right">Predicted</th>
                <th className="px-3 py-2.5 text-right">Actual</th>
                <th className="px-5 py-2.5 text-right">Gap</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {sortedBuilds.slice(0, 40).map((b) => {
                const diff = Math.round(b.actual * 100) - Math.round(b.predicted * 100)
                return (
                  <tr
                    key={`${b.so_id}|${b.fg_code}|${b.build_date}`}
                    className="hover:bg-secondary/40"
                  >
                    <td className="max-w-[220px] truncate px-5 py-2.5 font-medium">
                      {b.fg_name}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs">
                      {b.so_id}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground">
                      {formatDate(b.build_date)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">
                      {formatQty(b.planned_qty)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">
                      {formatQty(b.built_qty)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-[#C45C26]">
                      {Math.round(b.predicted * 100)}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold tabular-nums">
                      {Math.round(b.actual * 100)}%
                    </td>
                    <td
                      className={cn(
                        "px-5 py-2.5 text-right font-mono text-xs font-semibold tabular-nums",
                        diff === 0
                          ? "text-muted-foreground"
                          : diff > 0
                          ? "text-[#3D7A3D]"
                          : "text-[#B3402E]"
                      )}
                    >
                      {diff > 0 ? "+" : ""}
                      {diff}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
