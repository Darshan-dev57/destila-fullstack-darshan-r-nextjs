"use client"

import * as React from "react"
import {
  ChevronDown,
  ChevronRight,
  Search,
  X,
  Users,
  UserCheck,
  Building2,
  AlertTriangle,
  ArrowUpDown,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { formatDate, formatInr, formatQty } from "@/lib/format"
import type { ValueChainRow } from "@/lib/types"

const STAGE_ORDER = [
  "BOM not approved",
  "PO not raised",
  "PO awaiting approval",
  "PO raised (with supplier)",
  "Partly received",
  "In quality check",
  "Received, short",
] as const

const SEVERITY_ORDER = ["Critical", "Warning", "Watch"] as const

function severityTone(s: string) {
  return s === "Critical"
    ? "bg-[#FBEDE6] text-[#B3402E] border-[#F2D3C8]"
    : s === "Warning"
    ? "bg-[#FBF3E2] text-[#A9761A] border-[#EFE0BE]"
    : "bg-secondary text-muted-foreground border-border"
}

function severityDot(s: string) {
  return s === "Critical"
    ? "bg-[#B3402E]"
    : s === "Warning"
    ? "bg-[#C49426]"
    : "bg-muted-foreground/50"
}

function sumRisk(rows: ValueChainRow[]) {
  return rows.reduce((s, r) => s + r.value_at_risk, 0)
}

function countBy<T>(rows: T[], key: (r: T) => string): Record<string, number> {
  const m: Record<string, number> = {}
  for (const r of rows) {
    const k = key(r)
    m[k] = (m[k] ?? 0) + 1
  }
  return m
}

export function InboxExplorer({ rows: allRows }: { rows: ValueChainRow[] }) {
  const [view, setView] = React.useState<"customer" | "owner">("customer")
  const [search, setSearch] = React.useState("")
  const [stage, setStage] = React.useState<string | null>(null)
  const [severity, setSeverity] = React.useState<string | null>(null)
  const [owner, setOwner] = React.useState("all")
  const [customer, setCustomer] = React.useState("all")
  const [open, setOpen] = React.useState<Set<string>>(new Set())
  const [sortBy, setSortBy] = React.useState<"value" | "days">("value")

  const owners = React.useMemo(
    () => Array.from(new Set(allRows.map((r) => r.owner))).sort(),
    [allRows]
  )
  const customers = React.useMemo(
    () => Array.from(new Set(allRows.map((r) => r.customer))).sort(),
    [allRows]
  )

  const base = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    return allRows.filter((r) => {
      if (severity && r.severity !== severity) return false
      if (owner !== "all" && r.owner !== owner) return false
      if (customer !== "all" && r.customer !== customer) return false
      if (q) {
        const hay = `${r.customer} ${r.so_id} ${r.fg_code} ${r.fg_name} ${r.rm_code} ${r.rm_name} ${r.vendor} ${r.po_id} ${r.root_cause} ${r.owner}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [allRows, search, severity, owner, customer])

  const stageCounts = React.useMemo(() => countBy(base, (r) => r.stage), [base])
  const rows = React.useMemo(
    () => (stage ? base.filter((r) => r.stage === stage) : base),
    [base, stage]
  )

  const totalRisk = React.useMemo(() => sumRisk(rows), [rows])

  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const clearFilters = () => {
    setSearch("")
    setStage(null)
    setSeverity(null)
    setOwner("all")
    setCustomer("all")
  }

  const filtersActive =
    search !== "" || stage !== null || severity !== null || owner !== "all" || customer !== "all"

  return (
    <div className="space-y-4">
      {/* Summary */}
      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Open problems
          </div>
          <div className="mt-1 font-mono text-4xl font-semibold tracking-tighter tabular-nums">
            {rows.length}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            of {allRows.length} in the inbox
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Value at risk
          </div>
          <div className="mt-1 font-mono text-4xl font-semibold tracking-tighter tabular-nums text-[#B3402E]">
            {formatInr(totalRisk)}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            across {new Set(rows.map((r) => r.so_id)).size} orders
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Critical problems
          </div>
          <div className="mt-1 font-mono text-4xl font-semibold tracking-tighter tabular-nums">
            {rows.filter((r) => r.severity === "Critical").length}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {new Set(rows.map((r) => r.vendor)).size} suppliers involved
          </div>
        </div>
      </section>

      {/* Filters */}
      <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, order, part, supplier, PO…"
              className="h-9 w-full rounded-lg border border-border bg-background pl-9 pr-8 text-sm outline-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Search the inbox"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <select
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            aria-label="Filter by owner"
            className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="all">All owners</option>
            {owners.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>

          <select
            value={customer}
            onChange={(e) => setCustomer(e.target.value)}
            aria-label="Filter by customer"
            className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="all">All customers</option>
            {customers.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <div className="flex rounded-lg border border-border bg-background p-0.5">
            <button
              onClick={() => setView("customer")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors",
                view === "customer"
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Users className="h-3.5 w-3.5" />
              By customer
            </button>
            <button
              onClick={() => setView("owner")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors",
                view === "owner"
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <UserCheck className="h-3.5 w-3.5" />
              By owner
            </button>
          </div>

          {filtersActive && (
            <button
              onClick={clearFilters}
              className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>

        {/* Stage pipeline */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {STAGE_ORDER.map((s) => {
            const count = stageCounts[s] ?? 0
            const active = stage === s
            return (
              <button
                key={s}
                onClick={() => setStage(active ? null : s)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                  active
                    ? "border-foreground bg-foreground text-background"
                    : count === 0
                    ? "border-border text-muted-foreground/50"
                    : "border-border bg-background text-foreground hover:border-foreground/40"
                )}
              >
                {s}
                <span
                  className={cn(
                    "rounded-full px-1.5 py-px font-mono text-[10px] font-semibold",
                    active ? "bg-background/20 text-background" : "bg-secondary text-muted-foreground"
                  )}
                >
                  {count}
                </span>
              </button>
            )
          })}
        </div>

        {/* Severity */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {SEVERITY_ORDER.map((s) => {
            const count = base.filter((r) => r.severity === s).length
            const active = severity === s
            return (
              <button
                key={s}
                onClick={() => setSeverity(active ? null : s)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                  active
                    ? "border-foreground bg-foreground text-background"
                    : severityTone(s)
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", severityDot(s))} />
                {s}
                <span className="font-mono text-[10px]">{count}</span>
              </button>
            )
          })}

          <div className="ml-auto flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <ArrowUpDown className="h-3.5 w-3.5" />
            Sort
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "value" | "days")}
              className="rounded-md border border-border bg-background px-1.5 py-1 text-[11px] font-medium outline-none"
            >
              <option value="value">By value at risk</option>
              <option value="days">By days in stage</option>
            </select>
          </div>
        </div>
      </section>

      {/* Tree */}
      {rows.length === 0 ? (
        <section className="rounded-2xl border border-border bg-card p-12 text-center">
          <p className="text-sm font-medium">No problems match these filters.</p>
          <button
            onClick={clearFilters}
            className="mt-3 text-xs font-semibold text-primary hover:underline"
          >
            Clear all filters
          </button>
        </section>
      ) : view === "customer" ? (
        <CustomerTree
          rows={rows}
          open={open}
          toggle={toggle}
          setOpen={setOpen}
          sortBy={sortBy}
        />
      ) : (
        <OwnerTree rows={rows} open={open} toggle={toggle} setOpen={setOpen} sortBy={sortBy} />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Customer view: Customer → Sales order → Finished good → Raw material */
/* ------------------------------------------------------------------ */

function CustomerTree({
  rows,
  open,
  toggle,
  setOpen,
  sortBy,
}: {
  rows: ValueChainRow[]
  open: Set<string>
  toggle: (k: string) => void
  setOpen: React.Dispatch<React.SetStateAction<Set<string>>>
  sortBy: "value" | "days"
}) {
  const customers = React.useMemo(() => {
    const m = new Map<string, ValueChainRow[]>()
    for (const r of rows) {
      const arr = m.get(r.customer) ?? []
      arr.push(r)
      m.set(r.customer, arr)
    }
    return Array.from(m.entries()).sort(
      (a, b) => sumRisk(b[1]) - sumRisk(a[1])
    )
  }, [rows])

  const expandAll = () => {
    const all = new Set<string>()
    for (const [cust, cr] of customers) {
      all.add(`c:${cust}`)
      const sos = new Set(cr.map((r) => r.so_id))
      for (const so of sos) {
        all.add(`s:${cust}|${so}`)
        const fgs = new Set(cr.filter((r) => r.so_id === so).map((r) => r.fg_code))
        for (const fg of fgs) all.add(`f:${cust}|${so}|${fg}`)
      }
    }
    setOpen(all)
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
      <div className="flex items-center justify-between border-b border-border/70 px-5 py-3">
        <p className="text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{customers.length}</span>{" "}
          customers · click to open an order
        </p>
        <div className="flex items-center gap-2 text-xs font-semibold">
          <button onClick={expandAll} className="text-primary hover:underline">
            Expand all
          </button>
          <span className="text-border">·</span>
          <button onClick={() => setOpen(new Set())} className="text-muted-foreground hover:text-foreground">
            Collapse all
          </button>
        </div>
      </div>

      <div className="divide-y divide-border/70">
        {customers.map(([cust, cr]) => {
          const cKey = `c:${cust}`
          const cOpen = open.has(cKey)
          return (
            <div key={cust}>
              <GroupRow
                level={0}
                open={cOpen}
                onClick={() => toggle(cKey)}
                icon={<Building2 className="h-4 w-4" />}
                title={cust}
                subtitle={`${new Set(cr.map((r) => r.so_id)).size} orders · ${cr.length} problems`}
                right={`${formatInr(sumRisk(cr))} at risk`}
              />
              {cOpen && (
                <div className="border-t border-border/50 bg-background/40">
                  {Array.from(new Set(cr.map((r) => r.so_id)))
                    .sort((a, b) => {
                      const sa = cr.filter((r) => r.so_id === a)
                      const sb = cr.filter((r) => r.so_id === b)
                      return sumRisk(sb) - sumRisk(sa)
                    })
                    .map((so) => {
                      const sr = cr.filter((r) => r.so_id === so)
                      const sKey = `s:${cust}|${so}`
                      const sOpen = open.has(sKey)
                      return (
                        <div key={so}>
                          <GroupRow
                            level={1}
                            open={sOpen}
                            onClick={() => toggle(sKey)}
                            title={so}
                            subtitle={`due ${formatDate(sr[0].so_due_date)} · order ${formatInr(sr[0].so_value)}`}
                            right={`${formatInr(sumRisk(sr))} · ${sr.length} parts`}
                          />
                          {sOpen && (
                            <div className="bg-secondary/20">
                              {Array.from(new Set(sr.map((r) => r.fg_code)))
                                .sort((a, b) => {
                                  const sa = sr.filter((r) => r.fg_code === a)
                                  const sb = sr.filter((r) => r.fg_code === b)
                                  return sumRisk(sb) - sumRisk(sa)
                                })
                                .map((fg) => {
                                  const fr = sr.filter((r) => r.fg_code === fg)
                                  const fKey = `f:${cust}|${so}|${fg}`
                                  const fOpen = open.has(fKey)
                                  const ordered = [...fr].sort((a, b) =>
                                    sortBy === "value"
                                      ? b.value_at_risk - a.value_at_risk
                                      : b.days_in_stage - a.days_in_stage
                                  )
                                  return (
                                    <div key={fg}>
                                      <GroupRow
                                        level={2}
                                        open={fOpen}
                                        onClick={() => toggle(fKey)}
                                        title={fr[0].fg_name}
                                        subtitle={`build ${formatDate(fr[0].build_date)} · ${formatQty(fr[0].planned_qty)} units`}
                                        right={`${formatInr(sumRisk(fr))} · ${fr.length} parts`}
                                      />
                                      {fOpen && (
                                        <ul className="divide-y divide-border/50 bg-card">
                                          {ordered.map((r) => (
                                            <PartRow key={`${r.rm_code}-${r.po_id}`} row={r} />
                                          ))}
                                        </ul>
                                      )}
                                      {!fOpen && (
                                        <PartTeaser rows={ordered} onClick={() => toggle(fKey)} />
                                      )}
                                    </div>
                                  )
                                })}
                            </div>
                          )}
                        </div>
                      )
                    })}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Owner view: Owner → Supplier → rows                                 */
/* ------------------------------------------------------------------ */

function OwnerTree({
  rows,
  open,
  toggle,
  setOpen,
  sortBy,
}: {
  rows: ValueChainRow[]
  open: Set<string>
  toggle: (k: string) => void
  setOpen: React.Dispatch<React.SetStateAction<Set<string>>>
  sortBy: "value" | "days"
}) {
  const owners = React.useMemo(() => {
    const m = new Map<string, ValueChainRow[]>()
    for (const r of rows) {
      const arr = m.get(r.owner) ?? []
      arr.push(r)
      m.set(r.owner, arr)
    }
    return Array.from(m.entries()).sort(
      (a, b) => sumRisk(b[1]) - sumRisk(a[1])
    )
  }, [rows])

  const expandAll = () => {
    const all = new Set<string>()
    for (const [owner, or] of owners) {
      all.add(`o:${owner}`)
      for (const v of new Set(or.map((r) => r.vendor))) all.add(`v:${owner}|${v}`)
    }
    setOpen(all)
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
      <div className="flex items-center justify-between border-b border-border/70 px-5 py-3">
        <p className="text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{owners.length}</span>{" "}
          owners · each buyer sees their own problems and suppliers
        </p>
        <div className="flex items-center gap-2 text-xs font-semibold">
          <button onClick={expandAll} className="text-primary hover:underline">
            Expand all
          </button>
          <span className="text-border">·</span>
          <button onClick={() => setOpen(new Set())} className="text-muted-foreground hover:text-foreground">
            Collapse all
          </button>
        </div>
      </div>

      <div className="divide-y divide-border/70">
        {owners.map(([owner, or]) => {
          const oKey = `o:${owner}`
          const oOpen = open.has(oKey)
          const critical = or.filter((r) => r.severity === "Critical").length
          return (
            <div key={owner}>
              <GroupRow
                level={0}
                open={oOpen}
                onClick={() => toggle(oKey)}
                icon={
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
                    {owner
                      .split(" ")
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                }
                title={owner}
                subtitle={`${or.length} problems · ${critical} critical · ${new Set(or.map((r) => r.vendor)).size} suppliers`}
                right={`${formatInr(sumRisk(or))} at risk`}
              />
              {oOpen && (
                <div className="border-t border-border/50 bg-background/40">
                  {Array.from(new Set(or.map((r) => r.vendor)))
                    .sort((a, b) => {
                      const sa = or.filter((r) => r.vendor === a)
                      const sb = or.filter((r) => r.vendor === b)
                      return sumRisk(sb) - sumRisk(sa)
                    })
                    .map((vendor) => {
                      const vr = or.filter((r) => r.vendor === vendor)
                      const vKey = `v:${owner}|${vendor}`
                      const vOpen = open.has(vKey)
                      const ordered = [...vr].sort((a, b) => {
                        if (sortBy === "days") return b.days_in_stage - a.days_in_stage
                        const sev = (s: string) => (s === "Critical" ? 0 : s === "Warning" ? 1 : 2)
                        return sev(a.severity) - sev(b.severity) || b.days_in_stage - a.days_in_stage
                      })
                      return (
                        <div key={vendor}>
                          <GroupRow
                            level={1}
                            open={vOpen}
                            onClick={() => toggle(vKey)}
                            title={vendor}
                            subtitle={`${vr.length} problem${vr.length === 1 ? "" : "s"} · ${new Set(vr.map((r) => r.po_id)).size} POs · longest ${Math.max(...vr.map((r) => r.days_in_stage))} days`}
                            right={`${formatInr(sumRisk(vr))}`}
                          />
                          {vOpen && (
                            <ul className="divide-y divide-border/50 bg-card">
                              {ordered.map((r) => (
                                <PartRow key={`${r.rm_code}-${r.po_id}`} row={r} showCustomer />
                              ))}
                            </ul>
                          )}
                          {!vOpen && <PartTeaser rows={ordered} onClick={() => toggle(vKey)} />}
                        </div>
                      )
                    })}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Shared building blocks                                              */
/* ------------------------------------------------------------------ */

function GroupRow({
  level,
  open,
  onClick,
  title,
  subtitle,
  right,
  icon,
}: {
  level: 0 | 1 | 2
  open: boolean
  onClick: () => void
  title: React.ReactNode
  subtitle: string
  right: string
  icon?: React.ReactNode
}) {
  const pad = level === 0 ? "pl-4" : level === 1 ? "pl-9" : "pl-14"
  const text = level === 0 ? "text-sm font-semibold" : level === 1 ? "text-sm font-medium" : "text-xs font-semibold"
  return (
    <button
      onClick={onClick}
      aria-expanded={open}
      className={cn(
        "flex w-full items-center gap-2.5 py-3 pr-4 text-left transition-colors hover:bg-secondary/40",
        pad
      )}
    >
      <span className="text-muted-foreground">
        {open ? (
          <ChevronDown className="h-4 w-4" />
        ) : (
          <ChevronRight className="h-4 w-4" />
        )}
      </span>
      {icon}
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate", text)}>{title}</span>
        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
          {subtitle}
        </span>
      </span>
      <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-foreground/80">
        {right}
      </span>
    </button>
  )
}

function PartTeaser({
  rows,
  onClick,
}: {
  rows: ValueChainRow[]
  onClick: () => void
}) {
  const top = rows[0]
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-2 border-t border-border/40 bg-card py-2 pl-14 pr-4 text-left text-[11px] text-muted-foreground transition-colors hover:bg-secondary/30"
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", severityDot(top.severity))} />
      <span className="truncate">
        {top.rm_name} · {top.stage} · {top.owner}
        {rows.length > 1 ? ` · +${rows.length - 1} more` : ""}
      </span>
      <span className="ml-auto shrink-0 font-mono text-[10px] font-semibold text-foreground/70">
        show {rows.length}
      </span>
    </button>
  )
}

function PartRow({
  row,
  showCustomer,
}: {
  row: ValueChainRow
  showCustomer?: boolean
}) {
  const coverage =
    row.qty_needed > 0 ? Math.min(1, row.qty_usable / row.qty_needed) : 0
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-1.5 py-3 pl-14 pr-4 text-xs hover:bg-secondary/20">
      <div className="min-w-[180px] flex-1">
        <div className="flex items-center gap-2">
          <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", severityDot(row.severity))} />
          <span className="font-semibold text-foreground">{row.rm_name}</span>
          <span className="font-mono text-[10px] text-muted-foreground">{row.rm_code}</span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[10px] font-semibold",
              severityTone(row.severity)
            )}
          >
            {row.severity}
          </span>
          <span className="rounded-full bg-secondary px-1.5 py-px text-[10px] font-medium">
            {row.stage}
          </span>
          <span className="inline-flex items-center gap-1">
            <AlertTriangle className="h-3 w-3" />
            {row.root_cause}
          </span>
          {showCustomer && (
            <span>
              {row.customer} · {row.so_id}
            </span>
          )}
        </div>
      </div>

      <div className="w-[130px] shrink-0">
        <div className="flex items-baseline justify-between text-[10px] text-muted-foreground">
          <span>
            <span className="font-mono font-semibold text-foreground">{formatQty(row.qty_usable)}</span>
            {" / "}
            {formatQty(row.qty_needed)}
          </span>
          <span>{Math.round(coverage * 100)}%</span>
        </div>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
          <div
            className={cn(
              "h-full rounded-full",
              coverage >= 0.9 ? "bg-[#3D7A3D]" : coverage >= 0.5 ? "bg-[#C49426]" : "bg-[#B3402E]"
            )}
            style={{ width: `${Math.max(3, coverage * 100)}%` }}
          />
        </div>
      </div>

      <div className="w-[110px] shrink-0 text-[11px]">
        <div className="truncate font-medium text-foreground">{row.owner}</div>
        <div className="text-muted-foreground">{row.days_in_stage} days in stage</div>
      </div>

      <div className="w-[112px] shrink-0 text-right">
        <div className="font-mono font-semibold tabular-nums text-[#B3402E]">
          {formatInr(row.value_at_risk)}
        </div>
        <div className="truncate text-[10px] text-muted-foreground">
          {row.po_id ?? "no PO yet"}
        </div>
      </div>
    </li>
  )
}
