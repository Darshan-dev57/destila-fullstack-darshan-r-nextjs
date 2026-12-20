"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { formatInr, formatDateLong } from "@/lib/format"
import type { DayScore } from "@/lib/score"

export function DayStrip({
  month,
  asOf,
  byDay,
  selected,
  onSelect,
}: {
  month: string
  asOf: string
  byDay: DayScore[]
  selected: string | null
  onSelect: (date: string | null) => void
}) {
  const [hover, setHover] = React.useState<number | null>(null)
  const map = React.useMemo(
    () => new Map(byDay.map((d) => [d.date, d])),
    [byDay]
  )
  const [y, m] = month.split("-").map(Number)
  const days = new Date(y, m, 0).getDate()

  const cells = Array.from({ length: days }, (_, i) => {
    const day = i + 1
    const date = `${month}-${String(day).padStart(2, "0")}`
    return { date, day, data: map.get(date) }
  })

  const tone = (s: number) =>
    s >= 0.9 ? "bg-[#3D7A3D]" : s >= 0.6 ? "bg-[#C49426]" : "bg-[#B3402E]"

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_1px_2px_rgba(26,26,26,0.04)] sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight">
            Readiness by build day
          </h2>
          <p className="text-xs text-muted-foreground">
            Each bar is one day of the plan. Click a day to see the orders.
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-medium text-muted-foreground">
          <Legend className="bg-[#3D7A3D]" label="Ready" />
          <Legend className="bg-[#C49426]" label="At risk" />
          <Legend className="bg-[#B3402E]" label="Blocked" />
        </div>
      </div>

      <div className="mt-5 flex items-end gap-[3px]" role="group" aria-label="Days of the month">
        {cells.map((c) => {
          const s = c.data?.score ?? 0
          const isPast = c.date <= asOf
          const isSelected = selected === c.date
          const isHover = hover === c.day
          return (
            <div key={c.date} className="relative flex-1">
              <button
                aria-label={
                  c.data
                    ? `${formatDateLong(c.date)}: ${Math.round(s * 100)}% ready`
                    : `${formatDateLong(c.date)}: no builds planned`
                }
                onMouseEnter={() => setHover(c.day)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(c.day)}
                onBlur={() => setHover(null)}
                onClick={() => onSelect(isSelected ? null : c.date)}
                className={cn(
                  "group flex h-[92px] w-full items-end rounded-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected && "bg-secondary/70"
                )}
              >
                <span
                  className={cn(
                    "w-full rounded-[3px] transition-[height,opacity] duration-300 ease-out-expo",
                    c.data
                      ? tone(s)
                      : "bg-border",
                    isPast && c.data && "opacity-100",
                    !isPast && c.data && "opacity-55",
                    isHover && "opacity-100"
                  )}
                  style={{
                    height: c.data
                      ? `${Math.max(10, Math.round(s * 100))}%`
                      : "5px",
                  }}
                />
              </button>
              {isHover && (
                <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 w-max -translate-x-1/2 rounded-lg border border-border bg-popover px-3 py-2 text-left shadow-[0_6px_16px_-6px_rgba(26,26,26,0.18)]">
                  <div className="text-[11px] font-semibold text-foreground">
                    {formatDateLong(c.date)}
                  </div>
                  {c.data ? (
                    <div className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                      <div>
                        <span className="font-mono font-semibold text-foreground">
                          {Math.round(s * 100)}%
                        </span>{" "}
                        ready · {c.data.builds} build{c.data.builds === 1 ? "" : "s"}
                      </div>
                      <div>{formatInr(c.data.value_at_risk)} at risk</div>
                    </div>
                  ) : (
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      No builds planned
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
        <span className="hidden sm:inline">as of {asOf}</span>
        <span>{month}-{days}</span>
      </div>
    </section>
  )
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("h-2 w-2 rounded-[2px]", className)} />
      {label}
    </span>
  )
}
