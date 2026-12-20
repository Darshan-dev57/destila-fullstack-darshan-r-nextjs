/**
 * Prints the numbers quoted in the submission docs, straight from the engine.
 * Run with:  npm run report
 */
import { loadDataset } from "../src/lib/data"
import { backtest, scoreMonth, DEFAULT_PARAMS } from "../src/lib/score"
import { buildChaseList } from "../src/lib/actions"
import { databasePath } from "../src/lib/db"

const pct = (n: number) => `${(n * 100).toFixed(1)}%`
const cr = (n: number) => `₹${(n / 1e7).toFixed(2)} Cr`

const ds = loadDataset()
console.log("Database:", databasePath())
console.log("Rows loaded:", {
  salesOrders: ds.salesOrders.length,
  salesOrderLines: ds.salesOrderLines.length,
  productionPlan: ds.productionPlan.length,
  productionActuals: ds.productionActuals.length,
  products: ds.products.length,
  bom: ds.bom.length,
  purchaseOrders: ds.purchaseOrders.length,
  purchaseOrderLines: ds.purchaseOrderLines.length,
  receipts: ds.receipts.length,
  qualityChecks: ds.qualityChecks.length,
  inventory: ds.inventory.length,
  valueChain: ds.valueChain.length,
})
console.log("Default params:", DEFAULT_PARAMS)

console.log("\n=== Month scores (standard views) ===")
for (const [month, asOf, planStatus] of [
  ["2026-12", "2026-12-15", "final"],
  ["2027-01", "2026-12-15", "all"],
  ["2026-11", "2026-11-30", "final"],
  ["2026-10", "2026-10-31", "final"],
] as const) {
  const r = scoreMonth(ds, { month, asOf, planStatus })
  console.log(
    `${month} as of ${asOf} (${planStatus}): ${pct(r.score)} | value ${cr(
      r.value_total
    )} | at risk ${cr(r.value_at_risk)} | ready ${r.builds_ready}/${r.builds_total} | expected units ${Math.round(
      r.expected_units
    )}/${r.planned_units}`
  )
}

console.log("\n=== Back-tests ===")
for (const [asOf, month] of [
  ["2026-11-01", "2026-11"],
  ["2026-11-15", "2026-11"],
  ["2026-12-01", "2026-12"],
  ["2026-10-01", "2026-10"],
  ["2026-10-15", "2026-10"],
] as const) {
  const b = backtest(ds, asOf, month)
  console.log(
    `${month} as of ${asOf}: predicted ${pct(b.predicted_score)} (${cr(
      b.predicted_value
    )}) vs actual ${pct(b.actual_score)} (${cr(b.actual_value)}) | gap ${(
      b.gap * 100
    ).toFixed(1)} pts | in progress: ${b.in_progress} | observed through ${b.observed_through}`
  )
  for (const n of b.notes) console.log("   -", n)
}

console.log("\n=== December 2026 (as of 15 Dec) chase list, top 8 ===")
const dec = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
for (const a of buildChaseList(dec.top_blockers, dec.value_total).slice(0, 8)) {
  console.log(
    `${a.rank}. ${a.action} | ${a.owner} | ${a.vendor ?? "-"} | ${a.po ?? "no PO"} | ${cr(
      a.gainInr
    )} (+${a.gainPts.toFixed(1)} pts) | ${a.buildsAffected} builds | ${a.stage}`
  )
}

console.log("\n=== January 2027 draft (as of 15 Dec) chase list, top 5 ===")
const jan = scoreMonth(ds, { month: "2027-01", asOf: "2026-12-15", planStatus: "all" })
for (const a of buildChaseList(jan.top_blockers, jan.value_total).slice(0, 5)) {
  console.log(
    `${a.rank}. ${a.action} | ${a.owner} | ${a.vendor ?? "-"} | ${a.po ?? "no PO"} | ${cr(
      a.gainInr
    )} (+${a.gainPts.toFixed(1)} pts) | ${a.buildsAffected} builds | ${a.stage}`
  )
}
