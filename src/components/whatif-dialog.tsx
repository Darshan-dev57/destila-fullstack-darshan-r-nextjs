"use client"

import * as React from "react"
import { ArrowRight, Loader2, Sparkles, TrendingDown, TrendingUp } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { formatInr } from "@/lib/format"
import type { Blocker } from "@/lib/score"

type Mode = "arrive" | "move"

type WhatIfResult = {
  baseline: { score: number; value_at_risk: number; builds_ready: number }
  scenario: { score: number; value_at_risk: number; builds_ready: number }
  delta_score: number
  delta_value_at_risk: number
}

const blockerKey = (b: Blocker) => `${b.rm_code}|${b.po_id ?? ""}|${b.stage}`

export function WhatIfDialog({
  open,
  onOpenChange,
  month,
  asOf,
  blockers,
  initialPick = 0,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  month: string
  asOf: string
  blockers: Blocker[]
  initialPick?: number
}) {
  const [mode, setMode] = React.useState<Mode>("arrive")
  const [pickKey, setPickKey] = React.useState<string>("")
  const [qty, setQty] = React.useState<number>(0)
  const [date, setDate] = React.useState<string>("")
  const [loading, setLoading] = React.useState(false)
  const [result, setResult] = React.useState<WhatIfResult | null>(null)

  // "Move a date" only makes sense for a part that already has a PO.
  const options = React.useMemo(
    () => (mode === "move" ? blockers.filter((b) => b.po_id) : blockers),
    [blockers, mode]
  )
  const blocker = options.find((b) => blockerKey(b) === pickKey) ?? options[0]

  // On open, point at the blocker the user clicked in the dashboard.
  React.useEffect(() => {
    if (!open) return
    const wanted = blockers[Math.min(initialPick, Math.max(0, blockers.length - 1))]
    setResult(null)
    setLoading(false)
    if (wanted && mode === "move" && !wanted.po_id) {
      setMode("arrive")
      setPickKey(blockerKey(wanted))
    } else {
      setPickKey(wanted ? blockerKey(wanted) : "")
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPick])

  // Keep the chosen blocker valid when switching modes or when data changes.
  React.useEffect(() => {
    if (options.length === 0) return
    if (!options.some((b) => blockerKey(b) === pickKey)) {
      setPickKey(blockerKey(options[0]))
    }
  }, [options, pickKey])

  React.useEffect(() => {
    if (blocker) {
      setQty(Math.max(1, Math.ceil(blocker.qty_short)))
      setDate(blocker.build_date || asOf)
    }
    setResult(null)
  }, [blocker, asOf])

  const switchMode = (next: Mode) => {
    setMode(next)
    setResult(null)
    if (next === "move" && blocker && !blocker.po_id) {
      const firstWithPo = blockers.find((b) => b.po_id)
      if (firstWithPo) setPickKey(blockerKey(firstWithPo))
    }
  }

  const run = async () => {
    if (!blocker) return
    if (mode === "move" && !blocker.po_id) return
    setLoading(true)
    setResult(null)
    try {
      const body: Record<string, unknown> = { month, asOf }
      if (mode === "arrive") {
        body.extraOnHand = { [blocker.rm_code]: Math.max(1, qty) }
      } else {
        body.poDatesByPo = { [blocker.po_id as string]: date }
      }
      const res = await fetch("/api/whatif", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const json = (await res.json()) as WhatIfResult
      setResult(json)
    } finally {
      setLoading(false)
    }
  }

  const canMove = blockers.some((b) => b.po_id)
  const actionable = mode === "arrive" || !!blocker?.po_id

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            What if…
          </DialogTitle>
          <DialogDescription>
            Move one lever and watch the month score react. Nothing is saved.
          </DialogDescription>
        </DialogHeader>

        <div className="flex rounded-lg border border-border p-1">
          <button
            type="button"
            onClick={() => switchMode("arrive")}
            className={cn(
              "flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
              mode === "arrive"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            A part arrives
          </button>
          <button
            type="button"
            onClick={() => switchMode("move")}
            disabled={!canMove}
            className={cn(
              "flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40",
              mode === "move"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            A supplier date moves
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="whatif-part"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
            >
              Which part
            </label>
            <select
              id="whatif-part"
              value={blocker ? blockerKey(blocker) : ""}
              onChange={(e) => setPickKey(e.target.value)}
              className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {options.map((b) => (
                <option key={blockerKey(b)} value={blockerKey(b)}>
                  {b.rm_name} — {formatInr(b.gain_if_fixed)} locked
                </option>
              ))}
            </select>
          </div>

          {blocker && (
            <div className="rounded-lg bg-secondary/50 px-3 py-2 text-[11px] text-muted-foreground">
              {blocker.stage} · {blocker.vendor_name ?? "No supplier"} ·{" "}
              {blocker.po_id ?? "No PO yet"} · short {Math.round(blocker.qty_short)}{" "}
              units on the earliest affected build
            </div>
          )}

          {mode === "arrive" ? (
            <div>
              <label
                htmlFor="whatif-qty"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
              >
                Extra units of {blocker?.rm_name ?? "the part"} available now
              </label>
              <input
                id="whatif-qty"
                type="number"
                min={1}
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
                className="h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Treated as free stock in stores today.
              </p>
            </div>
          ) : (
            <div>
              <label
                htmlFor="whatif-date"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
              >
                New promised date for {blocker?.po_id ?? "the PO"}
              </label>
              <input
                id="whatif-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Moves the promise on every line of this PO. Build dates do not
                change.
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={run}
            disabled={loading || !blocker || !actionable}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                Run scenario <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>

        {result && blocker && (
          <div className="rounded-xl border border-border bg-background p-4">
            <div className="flex items-center justify-between">
              <div className="text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Today · {month}
                </div>
                <div className="font-mono text-2xl font-semibold tabular-nums">
                  {Math.round(result.baseline.score * 100)}%
                </div>
              </div>
              <ArrowRight className="h-5 w-5 text-muted-foreground" />
              <div className="text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Scenario
                </div>
                <div className="font-mono text-2xl font-semibold tabular-nums text-primary">
                  {Math.round(result.scenario.score * 100)}%
                </div>
              </div>
              <div
                className={cn(
                  "flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
                  result.delta_score >= 0
                    ? "bg-[#EAF1EA] text-[#3D7A3D]"
                    : "bg-[#F6E7DE] text-[#A84B1F]"
                )}
              >
                {result.delta_score >= 0 ? (
                  <TrendingUp className="h-3.5 w-3.5" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5" />
                )}
                {result.delta_score >= 0 ? "+" : ""}
                {(result.delta_score * 100).toFixed(1)} pts
              </div>
            </div>
            <div className="mt-3 border-t border-border pt-3 text-center text-xs text-muted-foreground">
              Value at risk goes from{" "}
              <span className="font-mono font-semibold text-foreground">
                {formatInr(result.baseline.value_at_risk)}
              </span>{" "}
              to{" "}
              <span className="font-mono font-semibold text-foreground">
                {formatInr(result.scenario.value_at_risk)}
              </span>
              {result.delta_score <= 0.00005 && (
                <span className="mt-1 block">
                  No change from this lever — another part is holding these
                  builds back.
                </span>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
