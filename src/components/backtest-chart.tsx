"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import type { BacktestResult } from "@/lib/score"

export function BacktestChart({
  byDay,
  month,
  inProgress,
  observedThrough,
}: {
  byDay: BacktestResult["by_day"]
  month: string
  inProgress: boolean
  observedThrough: string
}) {
  const [hover, setHover] = React.useState<string | null>(null)
  const map = new Map(byDay.map((d) => [d.date, d]))
  const [y, m] = month.split("-").map(Number)
  const days = new Date(y, m, 0).getDate()

  const cells = Array.from({ length: days }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, "0")}`
    return { date, day: i + 1, data: map.get(date) }
  })

  return (
    <section className="rounded-2xl border border-border bg-card shadow-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight">
            Predicted vs actually built, by day
          </h2>
          <p className="text-xs text-muted-foreground">
            Two bars per build day: what the score expected, and the share of
            that day&apos;s plan value actually built in the month.
          </p>
        </div>
        <div className="flex items-center gap-6 text-[11px] font-medium text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-[2px] bg-[#C45C26]" />
            Predicted
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-[2px] bg-[#1A1A1A]" />
            Actual built
          </span>
        </div>
      </div>

      <div
        className="relative mt-6 flex h-[150px] items-end gap-[3px] sm:gap-2"
        role="img"
        aria-label={`Bar chart of predicted versus actual build readiness by day for ${month}`}
      >
        {cells.map((c) => {
          const beyond = inProgress && c.date > observedThrough
          return (
            <div
              key={c.date}
              className="group relative flex h-full flex-1 items-end justify-center gap-[2px]"
              onMouseEnter={() => setHover(c.date)}
              onMouseLeave={() => setHover(null)}
            >
              <div
                className={cn(
                  "w-full max-w-[7px] rounded-t-[2px] bg-[#C45C26] transition-all duration-500",
                  beyond && "opacity-25"
                )}
                style={{
                  height: c.data ? `${Math.max(4, c.data.predicted * 100)}%` : "2px",
                  opacity: c.data ? (beyond ? 0.25 : 1) : 0.12,
                }}
              />
              <div
                className="w-full max-w-[7px] rounded-t-[2px] bg-[#1A1A1A] transition-all duration-500"
                style={{
                  height: c.data ? `${Math.max(4, c.data.actual * 100)}%` : "2px",
                  opacity: c.data ? (beyond ? 0.15 : 1) : 0.12,
                }}
              />
              {hover === c.date && c.data && (
                <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 w-max -translate-x-1/2 rounded-lg border border-border bg-popover px-3 py-2 shadow-lg">
                  <div className="text-[11px] font-semibold">{c.date}</div>
                  <div className="mt-1 flex items-center gap-3 text-[11px]">
                    <span className="text-[#C45C26]">
                      Predicted {Math.round(c.data.predicted * 100)}%
                    </span>
                    <span className="text-foreground">
                      Actual {Math.round(c.data.actual * 100)}%
                    </span>
                  </div>
                  {beyond && (
                    <div className="mt-0.5 text-[10px] text-muted-foreground">
                      after {observedThrough} — no actuals yet
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
      <div className="mt-2 flex justify-between font-mono text-[10px] text-muted-foreground/70">
        <span>{month}-01</span>
        {inProgress ? (
          <span>actuals run to {observedThrough}</span>
        ) : (
          <span>{month}-{days}</span>
        )}
        <span>{month}-{days}</span>
      </div>
    </section>
  )
}
