"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { History } from "lucide-react"

export function BacktestControls({
  month,
  asOf,
}: {
  month: string
  asOf: string
}) {
  const router = useRouter()
  const [a, setA] = React.useState(asOf)
  const [m, setM] = React.useState(month)

  React.useEffect(() => {
    setM(month)
    setA(asOf)
  }, [month, asOf])

  const go = (nextMonth: string, nextAsOf: string) => {
    setM(nextMonth)
    setA(nextAsOf)
    router.push(`/backtest?month=${nextMonth}&asOf=${nextAsOf}`)
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Score as of
        <input
          type="date"
          value={a}
          onChange={(e) => setA(e.target.value)}
          className="h-9 rounded-lg border border-border bg-card px-2.5 font-mono text-xs font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </label>
      <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Plan month
        <select
          value={m}
          onChange={(e) => {
            const next = e.target.value
            setM(next)
            setA(`${next}-01`)
          }}
          className="h-9 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="2026-10">October 2026</option>
          <option value="2026-11">November 2026</option>
          <option value="2026-12">December 2026</option>
        </select>
      </label>
      <button
        type="button"
        onClick={() => go(m, a)}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
      >
        <History className="h-3.5 w-3.5" />
        Run back-test
      </button>
      <div className="flex w-full flex-wrap gap-1.5 sm:w-auto">
        <button
          type="button"
          onClick={() => go("2026-11", "2026-11-01")}
          className="rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
        >
          Primary: 1 Nov → November
        </button>
        <button
          type="button"
          onClick={() => go("2026-12", "2026-12-01")}
          className="rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
        >
          1 Dec → December so far
        </button>
      </div>
    </div>
  )
}
