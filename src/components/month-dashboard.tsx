"use client"

import * as React from "react"
import { ScoreHero } from "@/components/score-hero"
import { DayStrip } from "@/components/day-strip"
import { BlockerList } from "@/components/blocker-list"
import { ChaseTable } from "@/components/chase-table"
import { DrilldownSheet } from "@/components/drilldown-sheet"
import { WhatIfDialog } from "@/components/whatif-dialog"
import type { Blocker, MonthScore } from "@/lib/score"
import type { ChaseAction } from "@/lib/actions"

export function MonthDashboard({
  data,
  delta,
  chase,
}: {
  data: MonthScore
  delta: number | null
  chase: ChaseAction[]
}) {
  const [selectedDay, setSelectedDay] = React.useState<string | null>(null)
  const [whatIfOpen, setWhatIfOpen] = React.useState(false)
  const [initialPick, setInitialPick] = React.useState(0)

  const dayBuilds = React.useMemo(
    () => data.builds.filter((b) => b.build_date === selectedDay),
    [data.builds, selectedDay]
  )

  const atRisk = data.builds.filter(
    (b) => b.status === "at_risk" || b.status === "blocked"
  ).length

  const openForBlocker = (b: Blocker) => {
    const idx = data.top_blockers.findIndex(
      (x) => x.rm_code === b.rm_code && x.po_id === b.po_id
    )
    setInitialPick(idx >= 0 ? idx : 0)
    setWhatIfOpen(true)
  }

  const openForAction = (a: ChaseAction) => {
    const idx = data.top_blockers.findIndex(
      (x) => x.rm_code === a.rmCode && (x.po_id ?? "") === (a.po ?? "")
    )
    setInitialPick(idx >= 0 ? idx : 0)
    setWhatIfOpen(true)
  }

  return (
    <div className="space-y-4">
      <ScoreHero
        month={data.month}
        asOf={data.as_of}
        score={data.score}
        valueAtRisk={data.value_at_risk}
        valueTotal={data.value_total}
        buildsReady={data.builds_ready}
        buildsTotal={data.builds_total}
        buildsAtRisk={atRisk}
        delta={delta}
        onWhatIf={() => {
          setInitialPick(0)
          setWhatIfOpen(true)
        }}
      />

      <DayStrip
        month={data.month}
        asOf={data.as_of}
        byDay={data.by_day}
        selected={selectedDay}
        onSelect={setSelectedDay}
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <BlockerList
            blockers={data.top_blockers}
            valueTotal={data.value_total}
            onPick={openForBlocker}
          />
        </div>
        <div className="lg:col-span-7">
          <ChaseTable actions={chase} onPick={openForAction} />
        </div>
      </div>

      <DrilldownSheet
        date={selectedDay}
        builds={dayBuilds}
        onClose={() => setSelectedDay(null)}
      />

      <WhatIfDialog
        open={whatIfOpen}
        onOpenChange={setWhatIfOpen}
        month={data.month}
        asOf={data.as_of}
        blockers={data.top_blockers}
        initialPick={initialPick}
      />
    </div>
  )
}
