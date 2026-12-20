import { NextRequest } from "next/server"
import { loadDataset } from "@/lib/data"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
  const ds = loadDataset()
  const { searchParams } = req.nextUrl

  const stages = searchParams.getAll("stage")
  const severities = searchParams.getAll("severity")
  const owners = searchParams.getAll("owner")
  const customers = searchParams.getAll("customer")
  const search = (searchParams.get("q") ?? "").toLowerCase().trim()

  let rows = ds.valueChain

  if (stages.length) rows = rows.filter((r) => stages.includes(r.stage))
  if (severities.length) rows = rows.filter((r) => severities.includes(r.severity))
  if (owners.length) rows = rows.filter((r) => owners.includes(r.owner))
  if (customers.length) rows = rows.filter((r) => customers.includes(r.customer))
  if (search) {
    rows = rows.filter((r) =>
      [
        r.customer,
        r.so_id,
        r.fg_code,
        r.fg_name,
        r.rm_code,
        r.rm_name,
        r.owner,
        r.vendor,
        r.po_id,
        r.root_cause,
      ]
        .join(" ")
        .toLowerCase()
        .includes(search)
    )
  }

  const countBy = (key: (r: (typeof rows)[number]) => string) => {
    const m = new Map<string, number>()
    for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + 1)
    return Object.fromEntries(m.entries())
  }

  const valueAtRisk = rows.reduce((s, r) => s + r.value_at_risk, 0)

  return Response.json({
    total: ds.valueChain.length,
    filtered: rows.length,
    value_at_risk: valueAtRisk,
    counts: {
      stage: countBy((r) => r.stage),
      severity: countBy((r) => r.severity),
      owner: countBy((r) => r.owner),
      customer: countBy((r) => r.customer),
    },
    rows,
  })
}
