"use client"

import * as React from "react"
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react"
import { NumberTicker } from "@/components/number-ticker"
import { formatInr, formatMonth } from "@/lib/format"
import { cn } from "@/lib/utils"

const tone = (pct: number) => (pct >= 90 ? "ok" : pct >= 60 ? "warn" : "bad")

const toneText = { ok: "text-[#3D7A3D]", warn: "text-[#A9761A]", bad: "text-[#B3402E]" } as const
const toneBar = { ok: "bg-[#3D7A3D]", warn: "bg-[#C49426]", bad: "bg-[#B3402E]" } as const

export function ScoreHero({
  month,
  asOf,
  score,
  valueAtRisk,
  valueTotal,
  buildsReady,
  buildsTotal,
  buildsAtRisk,
  delta,
  onWhatIf,
}: {
  month: string
  asOf: string
  score: number
  valueAtRisk: number
  valueTotal: number
  buildsReady: number
  buildsTotal: number
  buildsAtRisk: number
  delta: number | null
  onWhatIf: () => void
}) {
  const pct = Math.round(score * 100)
  const t = tone(pct)

  const onTimeValue = valueTotal - valueAtRisk

  return (
    <section className="animate-slide-up rounded-2xl border border-border bg-card shadow-card">
      <div className="p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
                {formatMonth(month)}
              </h1>
              <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground">
                as of{" "}
                {new Date(asOf + "T00:00:00").toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "short",
                })}
              </span>
              {delta !== null && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold",
                    Math.abs(delta) < 0.005
                      ? "bg-secondary text-muted-foreground"
                      : delta > 0
                      ? "bg-[#EAF1EA] text-[#3D7A3D]"
                      : "bg-[#F6E7DE] text-[#A84B1F]"
                  )}
                >
                  {Math.abs(delta) < 0.005 ? (
                    <Minus className="h-3 w-3" />
                  ) : delta > 0 ? (
                    <ArrowUpRight className="h-3 w-3" />
                  ) : (
                    <ArrowDownRight className="h-3 w-3" />
                  )}
                  {Math.abs(delta * 100).toFixed(0)} pts vs last month
                </span>
              )}
            </div>

            <div className="mt-3 flex items-end gap-3">
              <span
                className={cn(
                  "font-mono text-[64px] font-semibold leading-[0.85] tracking-tighter tabular-nums sm:text-[88px]",
                  toneText[t]
                )}
              >
                <NumberTicker value={pct} />
              </span>
              <div className="pb-1.5">
                <div className="text-sm font-semibold text-foreground">out of 100</div>
                <div className="text-sm text-muted-foreground">can be built on time</div>
              </div>
            </div>

            <div className="mt-4 max-w-[460px]">
              <div
                className="h-2 w-full overflow-hidden rounded-full bg-secondary"
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${pct}% of plan expected on time`}
              >
                <div
                  className={cn(
                    "h-full rounded-full transition-[width] duration-1000 ease-out-expo",
                    toneBar[t]
                  )}
                  style={{ width: `${Math.max(2, pct)}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                <span className="font-semibold text-foreground/80">
                  {formatInr(onTimeValue)}
                </span>{" "}
                of {formatInr(valueTotal)} planned value expected on time
              </p>
            </div>
          </div>

          <button
            onClick={onWhatIf}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground transition-colors duration-150 hover:border-primary/40 hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            What-if
          </button>
        </div>

        <dl className="mt-6 grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3">
          <div className="bg-card px-4 py-3.5">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Value at risk
            </dt>
            <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#B3402E]">
              {formatInr(valueAtRisk)}
            </dd>
            <dd className="text-[11px] text-muted-foreground">if nothing changes</dd>
          </div>
          <div className="bg-card px-4 py-3.5">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Builds ready
            </dt>
            <dd className="mt-1 font-mono text-lg font-semibold tabular-nums">
              {buildsReady}
              <span className="text-xs font-medium text-muted-foreground"> / {buildsTotal}</span>
            </dd>
            <dd className="text-[11px] text-muted-foreground">90%+ parts ready</dd>
          </div>
          <div className="bg-card px-4 py-3.5">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Builds at risk
            </dt>
            <dd
              className={cn(
                "mt-1 font-mono text-lg font-semibold tabular-nums",
                buildsAtRisk > 0 ? "text-[#B3402E]" : "text-foreground"
              )}
            >
              {buildsAtRisk}
            </dd>
            <dd className="text-[11px] text-muted-foreground">below 60% ready</dd>
          </div>
        </dl>
      </div>
    </section>
  )
}