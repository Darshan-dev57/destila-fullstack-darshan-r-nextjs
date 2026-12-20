"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { CalendarDays } from "lucide-react"
import { cn } from "@/lib/utils"
import { formatMonthShort } from "@/lib/format"

const MONTHS = ["2026-10", "2026-11", "2026-12", "2027-01"]

const DEFAULT_AS_OF: Record<string, string> = {
  "2026-10": "2026-10-31",
  "2026-11": "2026-11-30",
  "2026-12": "2026-12-15",
  "2027-01": "2026-12-15",
}

const LABEL: Record<string, string> = {
  "2026-10": "October",
  "2026-11": "November",
  "2026-12": "December",
  "2027-01": "January",
}

export function MonthSwitcher({
  month,
  asOf,
}: {
  month: string
  asOf: string
}) {
  const router = useRouter()

  const go = (m: string, a?: string) => {
    const next = a ?? DEFAULT_AS_OF[m] ?? asOf
    router.push(`/?month=${m}&asOf=${next}`)
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex rounded-xl border border-border bg-card p-1">
        {MONTHS.map((m) => {
          const active = m === month
          return (
            <button
              key={m}
              onClick={() => go(m)}
              className={cn(
                "relative rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                active
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              )}
            >
              {LABEL[m]}
              {m === "2027-01" && (
                <span
                  className={cn(
                    "ml-1 rounded px-1 py-0.5 text-[9px] font-bold uppercase",
                    active ? "bg-background/20" : "bg-secondary text-muted-foreground"
                  )}
                >
                  draft
                </span>
              )}
            </button>
          )
        })}
      </div>

      <label className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
        <CalendarDays className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">As of</span>
        <input
          type="date"
          value={asOf}
          onChange={(e) => go(month, e.target.value)}
          className="bg-transparent font-mono text-xs text-foreground outline-none"
          aria-label="As-of date"
        />
      </label>
    </div>
  )
}
