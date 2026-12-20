"use client"

import * as React from "react"
import { ChevronDown, Package, Truck, CheckCircle2, AlertTriangle, XCircle, Clock } from "lucide-react"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetBody,
} from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import { formatDateLong, formatInr, formatQty } from "@/lib/format"
import type { BuildReadiness, PartReadiness } from "@/lib/score"

export function DrilldownSheet({
  date,
  builds,
  onClose,
}: {
  date: string | null
  builds: BuildReadiness[]
  onClose: () => void
}) {
  const totalValue = builds.reduce((s, b) => s + b.value, 0)
  const atRisk = builds.reduce((s, b) => s + b.value * (1 - b.readiness), 0)
  const dayScore = totalValue > 0 ? 1 - atRisk / totalValue : 0

  return (
    <Sheet open={!!date} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>
            {date ? formatDateLong(date) : ""}
          </SheetTitle>
          <SheetDescription>
            {builds.length} build{builds.length === 1 ? "" : "s"} ·{" "}
            {formatInr(totalValue)} planned ·{" "}
            <span className="font-semibold text-foreground">
              {Math.round(dayScore * 100)}% ready
            </span>
          </SheetDescription>
        </SheetHeader>

        <SheetBody className="space-y-3">
          <div className="rounded-xl border border-border/70 bg-secondary/40 p-3 text-xs leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">Why this score:</span>{" "}
            a build is only as ready as its least-ready part. Expand a build to
            see the part that holds it back and what is on order.
          </div>

          {builds.length === 0 && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No builds planned for this day.
            </p>
          )}

          {builds.map((b) => (
            <BuildCard key={b.plan_line_id} build={b} />
          ))}
        </SheetBody>
      </SheetContent>
    </Sheet>
  )
}

function BuildCard({ build }: { build: BuildReadiness }) {
  const [open, setOpen] = React.useState(false)
  const pct = Math.round(build.readiness * 100)
  const tone =
    build.status === "done" || build.status === "ready"
      ? "ok"
      : build.status === "partial" || build.status === "at_risk"
      ? "warn"
      : "bad"

  const StatusIcon =
    tone === "ok" ? CheckCircle2 : tone === "warn" ? AlertTriangle : XCircle

  return (
    <div className="overflow-hidden rounded-xl border border-border/80 bg-background">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 p-3.5 text-left transition-colors hover:bg-secondary/40"
        aria-expanded={open}
      >
        <StatusIcon
          className={cn(
            "h-5 w-5 shrink-0",
            tone === "ok"
              ? "text-[#3D7A3D]"
              : tone === "warn"
              ? "text-[#C49426]"
              : "text-[#B3402E]"
          )}
          strokeWidth={1.8}
        />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{build.fg_name}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
            <span className="font-mono">{build.so_id}</span>
            <span>· {build.customer_name}</span>
            <span>· {formatQty(build.planned_qty)} units</span>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-mono text-sm font-semibold tabular-nums">
            {pct}%
          </div>
          <div className="text-[10px] text-muted-foreground">
            {formatInr(build.value)}
          </div>
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180"
          )}
        />
      </button>

      <div className="h-1 w-full bg-secondary">
        <div
          className={cn(
            "h-full transition-[width] duration-500",
            tone === "ok"
              ? "bg-[#3D7A3D]"
              : tone === "warn"
              ? "bg-[#C49426]"
              : "bg-[#B3402E]"
          )}
          style={{ width: `${pct}%` }}
        />
      </div>

      {open && (
        <div className="border-t border-border/70 p-3.5">
          {build.already_built > 0 && (
            <div className="mb-3 flex items-center gap-2 rounded-lg bg-[#EAF1EA] px-3 py-2 text-xs font-medium text-[#3D7A3D]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {formatQty(build.already_built)} units already built
            </div>
          )}
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Parts ({build.parts.length})
          </div>
          <ul className="space-y-2">
            {build.parts
              .slice()
              .sort((a, b) => a.readiness - b.readiness)
              .map((p) => (
                <PartRow key={p.rm_code} part={p} />
              ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function PartRow({ part }: { part: PartReadiness }) {
  const pct = Math.round(part.readiness * 100)
  const tone =
    part.readiness >= 0.9 ? "ok" : part.readiness >= 0.6 ? "warn" : "bad"

  return (
    <li className="rounded-lg border border-border/60 bg-card p-2.5">
      <div className="flex items-start gap-2">
        <Package className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={1.8} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-semibold">{part.rm_name}</span>
            <span
              className={cn(
                "shrink-0 font-mono text-[11px] font-semibold tabular-nums",
                tone === "ok"
                  ? "text-[#3D7A3D]"
                  : tone === "warn"
                  ? "text-[#A9761A]"
                  : "text-[#B3402E]"
              )}
            >
              {pct}%
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
            <div
              className={cn(
                "h-full rounded-full",
                tone === "ok"
                  ? "bg-[#3D7A3D]"
                  : tone === "warn"
                  ? "bg-[#C49426]"
                  : "bg-[#B3402E]"
              )}
              style={{ width: `${Math.max(3, pct)}%` }}
            />
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-muted-foreground">
            <span>
              {formatQty(part.qty_on_hand)} of {formatQty(part.qty_needed)} in stock
            </span>
            {part.qty_on_order > 0 && (
              <span className="inline-flex items-center gap-1">
                <Truck className="h-3 w-3" />
                {formatQty(part.qty_on_order)} on order
              </span>
            )}
            {part.promised_date && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {part.promised_date}
              </span>
            )}
            {part.vendor_name && <span>· {part.vendor_name}</span>}
            {part.po_id && <span className="font-mono">· {part.po_id}</span>}
          </div>
          <div className="mt-1 text-[10.5px] italic text-muted-foreground/80">
            {part.reason}
          </div>
        </div>
      </div>
    </li>
  )
}
