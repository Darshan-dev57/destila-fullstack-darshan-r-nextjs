import { NextRequest } from "next/server"
import { loadDataset } from "@/lib/data"
import { scoreMonth, type ScoreOverrides } from "@/lib/score"

export const dynamic = "force-dynamic"

type WhatIfBody = {
  month?: string
  asOf?: string
  /** Extra stock per RM: a part arrives. */
  extraOnHand?: Record<string, number>
  /** New promised date per PO line id. */
  poDates?: Record<string, string>
  /** New promised date per PO id (all lines). */
  poDatesByPo?: Record<string, string>
}

export async function POST(req: NextRequest) {
  const ds = loadDataset()
  const body = (await req.json()) as WhatIfBody
  const month = body.month ?? "2026-12"
  const asOf = body.asOf ?? "2026-12-15"

  const overrides: ScoreOverrides = {
    extraOnHandByRm: body.extraOnHand ?? {},
    poDateOverrides: body.poDates ?? {},
    poDateOverridesByPo: body.poDatesByPo ?? {},
  }

  const baseline = scoreMonth(ds, { month, asOf })
  const scenario = scoreMonth(ds, { month, asOf, overrides })

  return Response.json({
    month,
    as_of: asOf,
    baseline: {
      score: baseline.score,
      value_at_risk: baseline.value_at_risk,
      builds_ready: baseline.builds_ready,
    },
    scenario: {
      score: scenario.score,
      value_at_risk: scenario.value_at_risk,
      builds_ready: scenario.builds_ready,
    },
    delta_score: scenario.score - baseline.score,
    delta_value_at_risk: scenario.value_at_risk - baseline.value_at_risk,
    by_day: scenario.by_day,
  })
}
