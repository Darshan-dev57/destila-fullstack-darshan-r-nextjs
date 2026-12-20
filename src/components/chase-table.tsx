"use client"

import * as React from "react"
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { formatInr } from "@/lib/format"
import type { ChaseAction } from "@/lib/actions"

type SortKey = "gain" | "owner" | "part"

export function ChaseTable({
  actions,
  onPick,
}: {
  actions: ChaseAction[]
  onPick: (a: ChaseAction) => void
}) {
  const [sort, setSort] = React.useState<SortKey>("gain")
  const [asc, setAsc] = React.useState(false)
  const [owner, setOwner] = React.useState<string>("all")

  const owners = React.useMemo(
    () => Array.from(new Set(actions.map((a) => a.owner))).sort(),
    [actions]
  )

  const rows = React.useMemo(() => {
    let r = actions
    if (owner !== "all") r = r.filter((a) => a.owner === owner)
    const sorted = [...r].sort((a, b) => {
      if (sort === "gain") return b.gainInr - a.gainInr
      if (sort === "owner") return a.owner.localeCompare(b.owner)
      return a.part.localeCompare(b.part)
    })
    return asc ? sorted.reverse() : sorted
  }, [actions, owner, sort, asc])

  const toggle = (key: SortKey) => {
    if (sort === key) setAsc((v) => !v)
    else {
      setSort(key)
      setAsc(false)
    }
  }

  const SortIcon = ({ k }: { k: SortKey }) =>
    sort !== k ? (
      <ArrowUpDown className="h-3 w-3 opacity-40" />
    ) : asc ? (
      <ArrowUp className="h-3 w-3" />
    ) : (
      <ArrowDown className="h-3 w-3" />
    )

  return (
    <section className="flex h-full flex-col rounded-2xl border border-border bg-card shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight">
            What to chase first
          </h2>
          <p className="text-xs text-muted-foreground">
            Each action names the person who owns it.
          </p>
        </div>
        <select
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
          aria-label="Filter by owner"
          className="h-8 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="all">All owners</option>
          {owners.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border/70 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <th className="px-5 py-2.5">Action</th>
              <th className="px-3 py-2.5">
                <button
                  onClick={() => toggle("owner")}
                  className="inline-flex items-center gap-1 hover:text-foreground"
                >
                  Owner <SortIcon k="owner" />
                </button>
              </th>
              <th className="px-5 py-2.5 text-right">
                <button
                  onClick={() => toggle("gain")}
                  className="inline-flex items-center gap-1 hover:text-foreground"
                >
                  Unlocks <SortIcon k="gain" />
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {rows.map((a) => (
              <tr
                key={`${a.rmCode}-${a.po ?? "none"}-${a.rank}`}
                onClick={() => onPick(a)}
                className="cursor-pointer transition-colors hover:bg-secondary/50"
              >
                <td className="max-w-[280px] px-5 py-3">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded bg-secondary font-mono text-[10px] font-semibold text-muted-foreground">
                      {a.rank}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-medium text-foreground">
                        {a.action}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span className="font-mono">{a.partCode}</span>
                        {a.po && <span>· {a.po}</span>}
                        {a.buildsAffected > 1 && (
                          <span>· {a.buildsAffected} builds</span>
                        )}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
                      {a.owner
                        .split(" ")
                        .map((p) => p[0])
                        .slice(0, 2)
                        .join("")}
                    </span>
                    {a.owner}
                  </span>
                </td>
                <td className="whitespace-nowrap px-5 py-3 text-right">
                  <span className="block font-mono text-sm font-semibold tabular-nums">
                    {formatInr(a.gainInr)}
                  </span>
                  <span className="block text-[10px] font-medium text-muted-foreground">
                    +{a.gainPts.toFixed(1)} pts
                  </span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td
                  colSpan={3}
                  className="px-5 py-10 text-center text-sm text-muted-foreground"
                >
                  No actions for this owner.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
