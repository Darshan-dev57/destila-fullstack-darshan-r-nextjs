import { loadDataset } from "@/lib/data"
import { scoreMonth } from "@/lib/score"
import { buildChaseList } from "@/lib/actions"
import { MonthDashboard } from "@/components/month-dashboard"
import { MonthSwitcher } from "@/components/month-switcher"

export const dynamic = "force-dynamic"

function prevMonth(month: string): string {
  const [y, m] = month.split("-").map(Number)
  const d = new Date(y, m - 2, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

/** Same day-of-month in the previous month, clamped to that month's length. */
function sameDayPrevMonth(month: string, asOf: string): string {
  const day = Number(asOf.slice(8, 10))
  const p = prevMonth(month)
  const [y, m] = p.split("-").map(Number)
  const last = new Date(y, m, 0).getDate()
  return `${p}-${String(Math.min(day, last)).padStart(2, "0")}`
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; asOf?: string }>
}) {
  const sp = await searchParams
  const month = sp.month ?? "2026-12"
  const asOf = sp.asOf ?? "2026-12-15"

  const ds = loadDataset()
  const planStatus = month === "2027-01" ? "all" : "final"

  const data = scoreMonth(ds, { month, asOf, planStatus })
  const chase = buildChaseList(data.top_blockers, data.value_total)

  let delta: number | null = null
  const prev = prevMonth(month)
  if (prev >= "2026-10") {
    const prevData = scoreMonth(ds, {
      month: prev,
      asOf: sameDayPrevMonth(month, asOf),
      planStatus: prev === "2027-01" ? "all" : "final",
    })
    if (prevData.builds_total > 0) delta = data.score - prevData.score
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Plan readiness</h1>
          <p className="text-sm text-muted-foreground">
            How much of the plan can actually be built on time — and what to
            chase first.
          </p>
        </div>
        <MonthSwitcher month={month} asOf={asOf} />
      </header>

      <MonthDashboard data={data} delta={delta} chase={chase} />

      <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px] text-muted-foreground">
        <span>
          {data.builds_total} builds · {data.planned_units.toLocaleString("en-IN")} units ·{" "}
          {Math.round(data.expected_units).toLocaleString("en-IN")} expected on time
        </span>
        <span>
          Score = planned value × readiness, weighted. A build is as ready as its
          least-ready part.
        </span>
      </footer>
    </div>
  )
}
