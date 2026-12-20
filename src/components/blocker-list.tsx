"use client"

import * as React from "react"
import { ArrowUpRight, ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"
import { formatInr } from "@/lib/format"
import type { Blocker } from "@/lib/score"

export function BlockerList({
  blockers,
  valueTotal,
  onPick,
}: {
  blockers: Blocker[]
  valueTotal: number
  onPick: (b: Blocker) => void
}) {
  return (
    <section className="flex h-full flex-col rounded-2xl border border-border bg-card shadow-card">
      <div className="flex items-center justify-between border-b border-border/70 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight">
            What is holding the plan back
          </h2>
          <p className="text-xs text-muted-foreground">
            Ranked by the value it unlocks if fixed.
          </p>
        </div>
        <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
          {blockers.length}
        </span>
      </div>

      <ul className="divide-y divide-border/70">
        {blockers.slice(0, 7).map((b, i) => (
          <li key={`${b.rm_code}-${b.po_id}-${i}`}>
            <button
              onClick={() => onPick(b)}
              className="group flex w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-secondary/50"
            >
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-secondary font-mono text-[11px] font-semibold text-muted-foreground">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-semibold">
                    {b.rm_name}
                  </span>
                  <StageBadge stage={b.stage} />
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="truncate">
                    {b.owner}
                    {b.vendor_name ? ` · ${b.vendor_name}` : ""}
                  </span>
                  {b.builds_affected > 1 && (
                    <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium">
                      {b.builds_affected} builds
                    </span>
                  )}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-mono text-sm font-semibold tabular-nums text-[#B3402E]">
                  {formatInr(b.gain_if_fixed)}
                </span>
                <span className="block text-[10px] font-medium text-muted-foreground">
                  +{valueTotal > 0 ? ((b.gain_if_fixed / valueTotal) * 100).toFixed(1) : "0"} pts
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5" />
            </button>
          </li>
        ))}
        {blockers.length === 0 && (
          <li className="px-5 py-10 text-center text-sm text-muted-foreground">
            Nothing is blocking the plan. Every build is ready.
          </li>
        )}
      </ul>

      {blockers.length > 7 && (
        <div className="mt-auto border-t border-border/70 px-5 py-3 text-xs font-medium text-muted-foreground">
          + {blockers.length - 7} more in the chase list
        </div>
      )}
    </section>
  )
}

export function StageBadge({ stage }: { stage: string }) {
  const tone =
    stage === "BOM not approved" || stage === "PO not raised"
      ? "bg-[#F6E7DE] text-[#A84B1F]"
      : stage === "PO late"
      ? "bg-[#FBEDE6] text-[#B3402E]"
      : "bg-secondary text-muted-foreground"
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
        tone
      )}
    >
      {stage}
    </span>
  )
}
