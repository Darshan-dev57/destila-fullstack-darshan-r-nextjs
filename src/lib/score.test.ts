import { describe, expect, it } from "vitest"
import type { Dataset } from "./data"
import { backtest, DEFAULT_PARAMS, scoreMonth } from "./score"

function emptyDataset(): Dataset {
  return {
    salesOrders: [],
    salesOrderLines: [],
    productionPlan: [],
    productionActuals: [],
    products: [],
    bom: [],
    purchaseOrders: [],
    purchaseOrderLines: [],
    receipts: [],
    qualityChecks: [],
    inventory: [],
    customers: [],
    vendors: [],
    people: [],
    valueChain: [],
  }
}

/**
 * One build on 10 Dec: 10 × FG-1 worth ₹100 each (₹1,000).
 * Needs 2 × RM-A and 1 × RM-B per unit, so 20 RM-A and 10 RM-B.
 * RM-A is fully in stock; RM-B is the lever every test pulls.
 */
function baseDataset(): Dataset {
  const ds = emptyDataset()
  ds.customers.push({ customer_id: "C1", name: "Acme Retail", segment: "Retail" })
  ds.products.push(
    { product_code: "FG-1", name: "Chimney 60", type: "FG", category: "Chimney", uom: "pcs" },
    { product_code: "RM-A", name: "Glass", type: "RM", category: "Glass", uom: "pcs" },
    { product_code: "RM-B", name: "Motor", type: "RM", category: "Motor", uom: "pcs" }
  )
  ds.bom.push(
    { fg_code: "FG-1", rm_code: "RM-A", qty_per_fg: 2, bom_version: "1", bom_status: "approved" },
    { fg_code: "FG-1", rm_code: "RM-B", qty_per_fg: 1, bom_version: "1", bom_status: "approved" }
  )
  ds.salesOrders.push({
    so_id: "SO-1",
    customer_id: "C1",
    created_at: "2026-11-01 09:00",
    due_date: "2026-12-20",
    salesperson_id: "P1",
    status: "confirmed",
  })
  ds.salesOrderLines.push({
    so_line_id: "SO-1-L1",
    so_id: "SO-1",
    fg_code: "FG-1",
    qty: 10,
    unit_price: 100,
  })
  ds.productionPlan.push({
    plan_line_id: "PL-1",
    plan_version: "2026-12 final",
    plan_status: "final",
    build_date: "2026-12-10",
    so_id: "SO-1",
    fg_code: "FG-1",
    planned_qty: 10,
  })
  ds.vendors.push({ vendor_id: "V1", name: "Motor Co", country: "India", lane: "Domestic" })
  ds.people.push(
    { person_id: "P8", name: "Kavya Nair", department: "Procurement", role: "Buyer" },
    { person_id: "P13", name: "Suresh Pillai", department: "Quality", role: "Quality head" }
  )
  ds.inventory.push(
    { snapshot_date: "2026-12-01", rm_code: "RM-A", so_id: null, qty_usable: 20 },
    { snapshot_date: "2026-12-01", rm_code: "RM-B", so_id: null, qty_usable: 0 }
  )
  return ds
}

function addApprovedPo(
  ds: Dataset,
  promisedDate: string,
  qty = 10,
  rmCode = "RM-B",
  poId = "PO-1"
) {
  ds.purchaseOrders.push({
    po_id: poId,
    vendor_id: "V1",
    buyer_id: "P8",
    so_id: "SO-1",
    created_at: "2026-11-15 10:00",
    approved_at: "2026-11-15 12:00",
    currency: "INR",
    status: "approved",
  })
  ds.purchaseOrderLines.push({
    po_line_id: `${poId}-1`,
    po_id: poId,
    rm_code: rmCode,
    qty,
    unit_price: 50,
    promised_date: promisedDate,
    qty_received: 0,
  })
}

describe("scoreMonth", () => {
  it("scores 100% when every part is in stock", () => {
    const ds = baseDataset()
    ds.inventory[1].qty_usable = 10 // RM-B in stock
    const r = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    expect(r.score).toBeCloseTo(1)
    expect(r.builds_total).toBe(1)
    expect(r.builds[0].parts.every((p) => p.readiness === 1)).toBe(true)
    expect(r.value_at_risk).toBe(0)
  })

  it("scores low when a part is short and nothing is on order", () => {
    const ds = baseDataset()
    const r = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    const rmB = r.builds[0].parts.find((p) => p.rm_code === "RM-B")!
    expect(rmB.coverage).toBe(0)
    expect(rmB.readiness).toBe(0)
    // bottleneck 0, average (1 + 0) / 2 => 0.7*0 + 0.3*0.5
    expect(r.score).toBeCloseTo((1 - DEFAULT_PARAMS.bottleneckWeight) * 0.5, 5)
    expect(r.builds[0].status).toBe("blocked")
  })

  it("raises readiness when the missing part is on order and promised before the build", () => {
    const ds = baseDataset()
    addApprovedPo(ds, "2026-12-05")
    const r = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    const rmB = r.builds[0].parts.find((p) => p.rm_code === "RM-B")!
    // no delivery history => reliability 0.75, in-time promise 0.9
    expect(rmB.readiness).toBeCloseTo(0.75 * 0.9, 5)
    expect(r.score).toBeGreaterThan(0.5)
  })

  it("scores a late-promised PO lower than an in-time one", () => {
    const onTime = baseDataset()
    addApprovedPo(onTime, "2026-12-05")
    const late = baseDataset()
    addApprovedPo(late, "2026-12-20")
    const a = scoreMonth(onTime, { month: "2026-12", asOf: "2026-12-15" })
    const b = scoreMonth(late, { month: "2026-12", asOf: "2026-12-15" })
    expect(b.score).toBeLessThan(a.score)
  })

  it("ignores POs not approved as of the date", () => {
    const ds = baseDataset()
    addApprovedPo(ds, "2026-12-05")
    ds.purchaseOrders[0].approved_at = "2026-12-16 09:00"
    const r = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    expect(r.builds[0].parts.find((p) => p.rm_code === "RM-B")!.readiness).toBe(0)
  })

  it("uses supplier delivery history only from receipts before the as-of date", () => {
    const ds = baseDataset()
    addApprovedPo(ds, "2026-12-05")
    // the PO for RM-B existed since September
    ds.purchaseOrders[0].created_at = "2026-09-15 10:00"
    ds.purchaseOrders[0].approved_at = "2026-09-15 12:00"
    // an earlier snapshot so an October as-of date has stock data
    ds.inventory.push(
      { snapshot_date: "2026-10-01", rm_code: "RM-A", so_id: null, qty_usable: 20 },
      { snapshot_date: "2026-10-01", rm_code: "RM-B", so_id: null, qty_usable: 0 }
    )
    // an October delivery from the same vendor arrived 11 days late
    ds.purchaseOrders.push({
      po_id: "PO-OLD",
      vendor_id: "V1",
      buyer_id: "P8",
      so_id: "SO-1",
      created_at: "2026-09-20 10:00",
      approved_at: "2026-09-20 12:00",
      currency: "INR",
      status: "approved",
    })
    ds.purchaseOrderLines.push({
      po_line_id: "PO-OLD-1",
      po_id: "PO-OLD",
      rm_code: "RM-A",
      qty: 1,
      unit_price: 10,
      promised_date: "2026-10-01",
      qty_received: 1,
    })
    ds.receipts.push({
      receipt_id: "GRN-1",
      po_line_id: "PO-OLD-1",
      gate_date: "2026-10-10",
      grn_date: "2026-10-12",
      qty: 1,
    })

    const noHistory = scoreMonth(baseDatasetWithPo(), {
      month: "2026-12",
      asOf: "2026-12-15",
    })
    const withHistory = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    expect(withHistory.score).toBeLessThan(noHistory.score)

    // as of 5 Oct the late receipt is not known yet, so history is still clean
    const early = scoreMonth(ds, { month: "2026-12", asOf: "2026-10-05" })
    expect(
      early.builds[0].parts.find((p) => p.rm_code === "RM-B")!.readiness
    ).toBeCloseTo(
      noHistory.builds[0].parts.find((p) => p.rm_code === "RM-B")!.readiness,
      5
    )
  })

  it("counts a build as done when actuals cover the planned quantity", () => {
    const ds = baseDataset()
    ds.productionActuals.push({
      build_date: "2026-12-09",
      so_id: "SO-1",
      fg_code: "FG-1",
      built_qty: 10,
    })
    const r = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    expect(r.score).toBeCloseTo(1)
    expect(r.builds[0].status).toBe("done")
  })

  it("never lets a build score below its worst part or above its average part", () => {
    const ds = baseDataset()
    addApprovedPo(ds, "2026-12-20")
    const r = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    const parts = r.builds[0].parts.map((p) => p.readiness)
    const min = Math.min(...parts)
    const avg = parts.reduce((s, x) => s + x, 0) / parts.length
    expect(r.builds[0].readiness).toBeGreaterThanOrEqual(min - 1e-9)
    expect(r.builds[0].readiness).toBeLessThanOrEqual(avg + 1e-9)
  })

  it("allocates free stock proportionally when two builds compete for it", () => {
    const ds = baseDataset()
    ds.inventory[1].qty_usable = 10 // only half of the 20 RM-B needed
    // second identical build, needing another 10 RM-B
    ds.productionPlan.push({
      plan_line_id: "PL-2",
      plan_version: "2026-12 final",
      plan_status: "final",
      build_date: "2026-12-11",
      so_id: "SO-1",
      fg_code: "FG-1",
      planned_qty: 10,
    })
    const r = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    const rmB1 = r.builds[0].parts.find((p) => p.rm_code === "RM-B")!
    const rmB2 = r.builds[1].parts.find((p) => p.rm_code === "RM-B")!
    // each build gets 5 of the 10 it needs, not the whole 10
    expect(rmB1.qty_on_hand).toBeCloseTo(5, 5)
    expect(rmB2.qty_on_hand).toBeCloseTo(5, 5)
    expect(rmB1.coverage).toBeCloseTo(0.5, 5)
  })

  it("rewards in-stock value and reports blockers with an owner", () => {
    const ds = baseDataset()
    addApprovedPo(ds, "2026-12-20")
    const r = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    expect(r.top_blockers.length).toBeGreaterThan(0)
    const blocker = r.top_blockers[0]
    expect(blocker.rm_code).toBe("RM-B")
    expect(blocker.owner).toBe("Kavya Nair")
    expect(blocker.gain_if_fixed).toBeGreaterThan(0)
    expect(r.value_at_risk).toBeGreaterThan(0)
    expect(r.by_day.length).toBe(1)
    expect(r.by_day[0].date).toBe("2026-12-10")
  })

  it("does not let a PO raised for another sales order cover this build", () => {
    const ds = baseDataset()
    addApprovedPo(ds, "2026-12-05")
    ds.purchaseOrders[0].so_id = "SO-OTHER"
    const r = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    const rmB = r.builds[0].parts.find((p) => p.rm_code === "RM-B")!
    expect(rmB.qty_on_order).toBe(0)
    expect(rmB.readiness).toBe(0)
  })

  it("treats a part never bought on a PO but in stock as a free-issue consumable", () => {
    const ds = baseDataset()
    addApprovedPo(ds, "2026-12-05", 1, "RM-A")
    ds.inventory[1].qty_usable = 2 // RM-B: never on a PO, yet replenished in stores
    const r = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    const rmB = r.builds[0].parts.find((p) => p.rm_code === "RM-B")!
    expect(rmB.replenished).toBe(true)
    expect(rmB.readiness).toBe(1)
    expect(r.score).toBeCloseTo(1, 5)
  })

  it("keeps a part that is never on a PO and has zero stock as a blocker", () => {
    const ds = baseDataset()
    addApprovedPo(ds, "2026-12-05", 1, "RM-A")
    const r = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    const rmB = r.builds[0].parts.find((p) => p.rm_code === "RM-B")!
    expect(rmB.replenished).toBe(false)
    expect(rmB.readiness).toBe(0)
  })

  it("counts a post-snapshot delivery as stock once QC has passed by the as-of date", () => {
    const ds = baseDataset()
    addApprovedPo(ds, "2026-12-05")
    ds.receipts.push({
      receipt_id: "GRN-1",
      po_line_id: "PO-1-1",
      gate_date: "2026-12-07",
      grn_date: "2026-12-08",
      qty: 10,
    })
    ds.qualityChecks.push({
      receipt_id: "GRN-1",
      checked_at: "2026-12-09 10:00",
      qty_passed: 10,
      qty_rejected: 0,
      checked_by: "P13",
    })

    // Before the GRN: the delivery is still on order and promised in time.
    const before = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-07" })
    const b1 = before.builds[0].parts.find((p) => p.rm_code === "RM-B")!
    expect(b1.qty_on_order).toBe(10)
    expect(b1.qty_on_hand).toBe(0)
    expect(b1.readiness).toBeCloseTo(0.75 * 0.9, 5)

    // Landed but not yet quality-checked: counted separately, not usable stock.
    const unchecked = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-08" })
    const b2 = unchecked.builds[0].parts.find((p) => p.rm_code === "RM-B")!
    expect(b2.qty_on_hand).toBe(0)
    expect(b2.qty_on_order).toBe(0)
    expect(b2.qty_in_qc).toBe(10)
    expect(b2.readiness).toBeCloseTo(0.7, 5)
    expect(unchecked.top_blockers[0].stage).toBe("In quality check")
    expect(unchecked.top_blockers[0].owner).toBe("Suresh Pillai")

    // QC passed on 9 Dec: the delivery is usable stock by 15 Dec.
    const passed = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    const b3 = passed.builds[0].parts.find((p) => p.rm_code === "RM-B")!
    expect(b3.qty_on_hand).toBe(10)
    expect(b3.readiness).toBeCloseTo(1, 5)
  })

  it("calls out a raised but unapproved PO as awaiting approval", () => {
    const ds = baseDataset()
    addApprovedPo(ds, "2026-12-05")
    ds.purchaseOrders[0].approved_at = null
    ds.purchaseOrders[0].status = "draft"
    const r = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    const rmB = r.builds[0].parts.find((p) => p.rm_code === "RM-B")!
    expect(rmB.awaiting_approval).toBe(true)
    expect(rmB.qty_on_order).toBe(0)
    expect(rmB.readiness).toBe(0)
    expect(r.top_blockers[0].stage).toBe("PO awaiting approval")
    expect(r.top_blockers[0].po_id).toBe("PO-1")
  })

  it("ranks a blocker by the value unlocked when that one part is fixed", () => {
    const ds = baseDataset()
    const r = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    // RM-A is ready, RM-B is missing: 0.7 × 0 + 0.3 × 0.5 = 0.15.
    expect(r.builds[0].readiness).toBeCloseTo(0.15, 5)
    // Fixing RM-B lifts the build to 100%: unlocks 0.85 × ₹1,000.
    expect(r.top_blockers).toHaveLength(1)
    expect(r.top_blockers[0].gain_if_fixed).toBeCloseTo(850, 5)
  })

  it("falls back to the FG's median order price when the order has no line", () => {
    const ds = baseDataset()
    // SO-2 is planned for FG-1 but has no sales-order line; SO-3 quotes a
    // different price for the same product, so the median of [100, 120] is 110.
    ds.salesOrders.push({
      so_id: "SO-2",
      customer_id: "C1",
      created_at: "2026-11-02 09:00",
      due_date: "2026-12-20",
      salesperson_id: "P1",
      status: "confirmed",
    })
    ds.salesOrders.push({
      so_id: "SO-3",
      customer_id: "C1",
      created_at: "2026-11-03 09:00",
      due_date: "2026-12-20",
      salesperson_id: "P1",
      status: "confirmed",
    })
    ds.salesOrderLines.push({
      so_line_id: "SO-3-L1",
      so_id: "SO-3",
      fg_code: "FG-1",
      qty: 4,
      unit_price: 120,
    })
    ds.productionPlan.push({
      plan_line_id: "PL-2",
      plan_version: "2026-12 final",
      plan_status: "final",
      build_date: "2026-12-11",
      so_id: "SO-2",
      fg_code: "FG-1",
      planned_qty: 4,
    })
    const r = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    const b2 = r.builds.find((b) => b.so_id === "SO-2")!
    expect(b2.price_source).toBe("fg_median")
    expect(b2.unit_price).toBeCloseTo(110, 5) // median of ₹100 and ₹120
    expect(b2.value).toBeCloseTo(440, 5)
  })
})

function baseDatasetWithPo(): Dataset {
  const ds = baseDataset()
  addApprovedPo(ds, "2026-12-05")
  return ds
}

describe("what-if overrides", () => {
  it("a part arriving lifts the score", () => {
    const ds = baseDataset()
    const before = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    const after = scoreMonth(ds, {
      month: "2026-12",
      asOf: "2026-12-15",
      overrides: { extraOnHandByRm: { "RM-B": 10 } },
    })
    expect(after.score).toBeCloseTo(1)
    expect(after.score).toBeGreaterThan(before.score)
  })

  it("moving a PO promise before the build date lifts the score", () => {
    const ds = baseDataset()
    addApprovedPo(ds, "2026-12-20")
    const before = scoreMonth(ds, { month: "2026-12", asOf: "2026-12-15" })
    const after = scoreMonth(ds, {
      month: "2026-12",
      asOf: "2026-12-15",
      overrides: { poDateOverridesByPo: { "PO-1": "2026-12-05" } },
    })
    expect(after.score).toBeGreaterThan(before.score)
  })

  it("does not mutate the dataset", () => {
    const ds = baseDataset()
    const snapshot = JSON.stringify(ds)
    scoreMonth(ds, {
      month: "2026-12",
      asOf: "2026-12-15",
      overrides: { extraOnHandByRm: { "RM-B": 10 }, poDateOverridesByPo: { "PO-1": "2026-12-05" } },
    })
    expect(JSON.stringify(ds)).toBe(snapshot)
  })
})

describe("backtest", () => {
  it("compares the score as of a date with what was actually built", () => {
    const ds = baseDataset()
    ds.productionActuals.push({
      build_date: "2026-12-10",
      so_id: "SO-1",
      fg_code: "FG-1",
      built_qty: 10,
    })
    const r = backtest(ds, "2026-12-01", "2026-12")
    // on 1 Dec RM-B was short, so it predicted less than 100%
    expect(r.predicted_score).toBeLessThan(1)
    expect(r.actual_score).toBeCloseTo(1)
    // gap = actual - predicted, so under-prediction is positive
    expect(r.gap).toBeGreaterThan(0)
    expect(r.builds.length).toBe(1)
    expect(r.builds[0].built_qty).toBe(10)
    expect(r.by_day.length).toBe(1)
  })

  it("scores actual fulfilment proportionally for a partial build", () => {
    const ds = baseDataset()
    ds.inventory[1].qty_usable = 10
    ds.productionActuals.push({
      build_date: "2026-12-10",
      so_id: "SO-1",
      fg_code: "FG-1",
      built_qty: 4,
    })
    const r = backtest(ds, "2026-12-01", "2026-12")
    expect(r.predicted_score).toBeCloseTo(1)
    expect(r.actual_score).toBeCloseTo(0.4)
  })

  it("flags a month whose data stops before month end as in progress", () => {
    const ds = baseDataset()
    ds.productionActuals.push({
      build_date: "2026-12-10",
      so_id: "SO-1",
      fg_code: "FG-1",
      built_qty: 2,
    })
    const r = backtest(ds, "2026-12-01", "2026-12")
    expect(r.observed_through).toBe("2026-12-10")
    expect(r.in_progress).toBe(true)
    expect(r.notes[0]).toMatch(/still in progress/i)
  })
})
