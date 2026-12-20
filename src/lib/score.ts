import type { Dataset, Indexes } from "./data"
import { buildIndexes } from "./data"
import type { ProductionPlan } from "./types"

/* ------------------------------------------------------------------ *
 * Plan Readiness Score
 *
 * "How much of this month's plan can we actually build on time?"
 *
 * One number per month / day / order / product, as of any date.
 *
 * A build is only as ready as its least-ready part: one missing part
 * stops the line. So we score every BOM part from what is known on the
 * as-of date, then blend the bottleneck (75%) with the average part
 * (25%). Parts are valued by the sales-order price, so the month score
 * is the share of planned rupee value we expect to build on time.
 *
 * Every input is bounded and explainable:
 *   - stock on hand            (latest snapshot on or before as-of)
 *   - stock allocated to order (snapshot rows tagged to this SO)
 *   - receipts after snapshot  (GRN <= as-of, usable once QC passed)
 *   - on order                 (approved PO for this SO, not yet received)
 *   - promised date            (vs the build date)
 *   - supplier reliability     (on-time rate from receipts on/before as-of)
 *   - free-issue consumables   (never on a PO, always replenished)
 *   - BOM approval             (pending BOM halves readiness)
 *   - already built            (actuals up to as-of, oldest plan first)
 * ------------------------------------------------------------------ */

export type ScoreParams = {
  /** 0 = pure average of parts, 1 = pure bottleneck. */
  bottleneckWeight: number
  /** Readiness multiplier when the BOM is still pending approval. */
  pendingBomPenalty: number
  /** Readiness multiplier when a part is short and nothing is on order. */
  noPoPenalty: number
  /** Confidence that an on-order part promised after the build date arrives in time. */
  latePromiseConfidence: number
  /** Confidence that an on-order part promised before the build date arrives in time. */
  inTimePromiseConfidence: number
  /** Confidence that stock sitting in quality check clears in time. */
  qcPendingConfidence: number
  /** Floor for supplier reliability so a bad history cannot zero a part. */
  minReliability: number
}

export const DEFAULT_PARAMS: ScoreParams = {
  bottleneckWeight: 0.7,
  pendingBomPenalty: 0.5,
  noPoPenalty: 0.5,
  latePromiseConfidence: 0.5,
  inTimePromiseConfidence: 0.9,
  qcPendingConfidence: 0.7,
  minReliability: 0.5,
}

export type PartReadiness = {
  rm_code: string
  rm_name: string
  qty_needed: number
  qty_on_hand: number
  qty_on_order: number
  qty_on_order_in_time: number
  qty_in_qc: number
  replenished: boolean
  /** A PO exists for this order but was not approved by the as-of date. */
  awaiting_approval: boolean
  bom_status: string
  coverage: number
  readiness: number
  reason: string
  vendor_id: string | null
  vendor_name: string | null
  po_id: string | null
  promised_date: string | null
  buyer_name: string | null
  unit_price: number
}

export type BuildReadiness = {
  plan_line_id: string
  so_id: string
  customer_name: string
  fg_code: string
  fg_name: string
  build_date: string
  planned_qty: number
  unit_price: number
  price_source: "order" | "fg_median"
  value: number
  readiness: number
  status: "done" | "partial" | "ready" | "at_risk" | "blocked"
  already_built: number
  blocking_part: PartReadiness | null
  parts: PartReadiness[]
}

export type DayScore = {
  date: string
  score: number
  value_total: number
  value_at_risk: number
  builds: number
  ready_builds: number
}

export type Blocker = {
  rm_code: string
  rm_name: string
  stage: string
  reason: string
  builds_affected: number
  value_at_risk: number
  owner: string
  vendor_name: string | null
  po_id: string | null
  gain_if_fixed: number
  /** Units still missing for the least-covered affected build. */
  qty_short: number
  /** Earliest build date the part blocks. */
  build_date: string
}

export type MonthScore = {
  month: string
  as_of: string
  score: number
  planned_units: number
  expected_units: number
  value_total: number
  value_at_risk: number
  builds_total: number
  builds_ready: number
  by_day: DayScore[]
  top_blockers: Blocker[]
  builds: BuildReadiness[]
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** Latest inventory snapshot on or before the as-of date. */
function latestSnapshotDate(dates: string[], asOf: string): string | null {
  let best: string | null = null
  for (const d of dates) if (d <= asOf && (!best || d > best)) best = d
  return best
}

export type ScoreOverrides = {
  /** Simulated extra usable stock per RM (a part "arrives"). */
  extraOnHandByRm?: Record<string, number>
  /** Simulated new promised date per PO line (a supplier date "moves"). */
  poDateOverrides?: Record<string, string>
  /** Simulated new promised date for every line of a PO. */
  poDateOverridesByPo?: Record<string, string>
}

export type ScoreOptions = {
  /** Only use data dated on or before this day. */
  asOf: string
  /** Month as YYYY-MM. */
  month: string
  /** Only plan rows in this status (final by default). */
  planStatus?: string
  params?: Partial<ScoreParams>
  /** What-if overlays; never mutate the underlying dataset. */
  overrides?: ScoreOverrides
}

/** Everything the engine knows "as of" a date — no future data leaks in. */
type AsOfState = {
  snapshotDate: string | null
  /** Free (untagged) stock per RM at the snapshot, plus what-if arrivals. */
  freeStock: Map<string, number>
  /** Stock held for a specific sales order: snapshot rows + passed receipts after snapshot. */
  soStock: Map<string, Map<string, number>>
  /** Total usable stock per RM at the snapshot, before any allocation. */
  rawStock: Map<string, number>
  /** Outstanding quantity per PO line, counted from receipts dated on/before as-of. */
  outstandingByLine: Map<string, number>
  /** Vendor on-time rate from receipts on/before as-of. */
  reliability: Map<string, number>
  /** Landed after the snapshot but still awaiting QC on the as-of date. */
  pendingQc: Map<string, Map<string, number>>
  /** Parts never bought on a PO (as of this date) yet carrying stock: free-issue consumables. */
  replenished: Set<string>
}

function buildAsOfState(
  ds: Dataset,
  idx: Indexes,
  asOf: string,
  overrides?: ScoreOverrides
): AsOfState {
  const snapshotDate = latestSnapshotDate(idx.snapshotDates, asOf)
  const stockRows = snapshotDate ? idx.inventoryByDate.get(snapshotDate) ?? [] : []

  const rawStock = new Map<string, number>()
  const freeStock = new Map<string, number>()
  const soStock = new Map<string, Map<string, number>>()

  for (const row of stockRows) {
    rawStock.set(row.rm_code, (rawStock.get(row.rm_code) ?? 0) + row.qty_usable)
    if (row.so_id) {
      const m = soStock.get(row.rm_code) ?? new Map<string, number>()
      m.set(row.so_id, (m.get(row.so_id) ?? 0) + row.qty_usable)
      soStock.set(row.rm_code, m)
    } else {
      freeStock.set(row.rm_code, (freeStock.get(row.rm_code) ?? 0) + row.qty_usable)
    }
  }

  if (overrides?.extraOnHandByRm) {
    for (const [rm, qty] of Object.entries(overrides.extraOnHandByRm)) {
      freeStock.set(rm, (freeStock.get(rm) ?? 0) + qty)
    }
  }

  const receivedByAsOf = new Map<string, number>()
  const pendingQc = new Map<string, Map<string, number>>()
  const relStats = new Map<string, { onTime: number; total: number }>()

  for (const rec of ds.receipts) {
    const grn = rec.grn_date ?? rec.gate_date
    if (!grn || grn > asOf) continue
    const line = idx.poLineById.get(rec.po_line_id)
    if (!line) continue
    const po = idx.poById.get(line.po_id)
    if (!po) continue

    receivedByAsOf.set(
      rec.po_line_id,
      (receivedByAsOf.get(rec.po_line_id) ?? 0) + rec.qty
    )

    // Supplier on-time history: the truck's gate entry (or GRN if gate is blank)
    // against the promised date. Note 346 receipts have no gate date.
    const arrival = rec.gate_date ?? grn
    const s = relStats.get(po.vendor_id) ?? { onTime: 0, total: 0 }
    s.total += 1
    if (line.promised_date && arrival <= line.promised_date) s.onTime += 1
    relStats.set(po.vendor_id, s)

    // Deliveries after the stock snapshot are not in the snapshot yet.
    // They only become usable stock once a quality check has passed by as-of.
    if (snapshotDate && grn > snapshotDate) {
      const qc = idx.qcByReceipt.get(rec.receipt_id)
      const passedByAsOf = qc && qc.checked_at.slice(0, 10) <= asOf ? qc : undefined
      if (passedByAsOf) {
        if (passedByAsOf.qty_passed > 0) {
          const m = soStock.get(line.rm_code) ?? new Map<string, number>()
          m.set(po.so_id, (m.get(po.so_id) ?? 0) + passedByAsOf.qty_passed)
          soStock.set(line.rm_code, m)
        }
        // rejected quantity is simply not usable and no longer on order
      } else {
        const m = pendingQc.get(line.rm_code) ?? new Map<string, number>()
        m.set(po.so_id, (m.get(po.so_id) ?? 0) + rec.qty)
        pendingQc.set(line.rm_code, m)
      }
    }
  }

  const outstandingByLine = new Map<string, number>()
  for (const pol of ds.purchaseOrderLines) {
    const out = Math.max(0, pol.qty - (receivedByAsOf.get(pol.po_line_id) ?? 0))
    if (out > 0) outstandingByLine.set(pol.po_line_id, out)
  }

  const reliability = new Map<string, number>()
  for (const [vendorId, s] of relStats) {
    reliability.set(vendorId, s.total > 0 ? s.onTime / s.total : 0.75)
  }

  // Parts that can be on a PO as of this date.
  const poRms = new Set<string>()
  for (const pol of ds.purchaseOrderLines) {
    const po = idx.poById.get(pol.po_id)
    if (po && po.created_at <= asOf) poRms.add(pol.rm_code)
  }

  // A part never bought on a PO (as of this date), while other parts are,
  // but sitting in stores is a free-issue consumable (screws, labels,
  // manuals...). It is replenished locally and should not cap every build.
  // New parts with no PO and zero stock (e.g. January's new glass) stay
  // hard blockers. The `poRms.size > 0` guard stops a toy dataset with no
  // purchase history at all from treating every stocked part as free-issue.
  const replenished = new Set<string>()
  if (poRms.size > 0) {
    for (const b of ds.bom) {
      if (!poRms.has(b.rm_code) && (rawStock.get(b.rm_code) ?? 0) > 0) {
        replenished.add(b.rm_code)
      }
    }
  }

  return {
    snapshotDate,
    freeStock,
    soStock,
    rawStock,
    outstandingByLine,
    reliability,
    pendingQc,
    replenished,
  }
}

/**
 * Allocate actual production to plan lines, oldest first, using only
 * actuals dated on or before as-of. A sales order + product can have many
 * daily plan lines; sequential allocation stops each line being counted
 * as "already built" from the same cumulative actual quantity.
 */
function allocateBuiltByPlanLine(ds: Dataset, asOf: string): Map<string, number> {
  const builtByKey = new Map<string, number>()
  for (const a of ds.productionActuals) {
    if (a.build_date > asOf) continue
    const k = `${a.so_id}|${a.fg_code}`
    builtByKey.set(k, (builtByKey.get(k) ?? 0) + a.built_qty)
  }

  const linesByKey = new Map<string, ProductionPlan[]>()
  for (const line of ds.productionPlan) {
    if (line.plan_status !== "final") continue
    const k = `${line.so_id}|${line.fg_code}`
    const arr = linesByKey.get(k) ?? []
    arr.push(line)
    linesByKey.set(k, arr)
  }

  const out = new Map<string, number>()
  for (const [k, lines] of linesByKey) {
    let remaining = builtByKey.get(k) ?? 0
    if (remaining <= 0) continue
    lines.sort(
      (a, b) =>
        a.build_date.localeCompare(b.build_date) ||
        a.plan_line_id.localeCompare(b.plan_line_id)
    )
    for (const l of lines) {
      if (remaining <= 0) break
      const take = Math.min(remaining, l.planned_qty)
      out.set(l.plan_line_id, take)
      remaining -= take
    }
  }
  return out
}

/** Unit price for SO × FG, falling back to that FG's median order price. */
export function priceFor(
  idx: Indexes,
  soId: string,
  fgCode: string
): { price: number; source: "order" | "fg_median" } {
  const exact = idx.priceBySoFg.get(`${soId}|${fgCode}`)
  if (exact !== undefined) return { price: exact, source: "order" }
  return { price: idx.medianPriceByFg.get(fgCode) ?? 0, source: "fg_median" }
}

/** Most frequent key used per RM (the data has one buyer and one vendor per RM). */
function mostCommonByRm(
  ds: Dataset,
  idx: Indexes,
  pick: (po: { buyer_id: string; vendor_id: string }) => string
): Map<string, string> {
  const counts = new Map<string, Map<string, number>>()
  for (const pol of ds.purchaseOrderLines) {
    const po = idx.poById.get(pol.po_id)
    if (!po) continue
    const k = pick(po)
    const m = counts.get(pol.rm_code) ?? new Map<string, number>()
    m.set(k, (m.get(k) ?? 0) + 1)
    counts.set(pol.rm_code, m)
  }
  const out = new Map<string, string>()
  for (const [rm, m] of counts) {
    let best: string | null = null
    let bestN = -1
    for (const [k, n] of m) if (n > bestN) [best, bestN] = [k, n]
    if (best) out.set(rm, best)
  }
  return out
}

/** Owners for a chase action: PO buyer, else the buyer who usually buys that RM. */
function ownershipLookup(ds: Dataset, idx: Indexes) {
  const buyerByRm = mostCommonByRm(ds, idx, (po) => po.buyer_id)
  const vendorByRm = mostCommonByRm(ds, idx, (po) => po.vendor_id)

  const buyerCounts = new Map<string, number>()
  for (const po of ds.purchaseOrders) {
    buyerCounts.set(po.buyer_id, (buyerCounts.get(po.buyer_id) ?? 0) + 1)
  }
  let fallbackBuyerId: string | null = null
  let bestN = -1
  for (const [b, n] of buyerCounts) if (n > bestN) [fallbackBuyerId, bestN] = [b, n]
  const purchaseHead =
    ds.people.find((p) => p.role.toLowerCase() === "purchase head")?.person_id ??
    fallbackBuyerId
  const npdHead = ds.people.find((p) => p.role.toLowerCase() === "npd head")?.person_id
  const qualityHead = ds.people.find((p) => p.role.toLowerCase() === "quality head")?.person_id

  const name = (id: string | null | undefined, fallback: string) =>
    (id && idx.personById.get(id)?.name) || fallback

  return {
    usualVendorName: (rm: string): string | null => {
      const v = vendorByRm.get(rm)
      return v ? idx.vendorById.get(v)?.name ?? null : null
    },
    usualVendorId: (rm: string): string | null => vendorByRm.get(rm) ?? null,
    usualBuyerName: (rm: string): string | null => {
      const b = buyerByRm.get(rm)
      return b ? idx.personById.get(b)?.name ?? null : null
    },
    purchaseHeadName: name(purchaseHead, "Purchase head"),
    npdHeadName: name(npdHead, "NPD head"),
    qualityHeadName: name(qualityHead, "Quality head"),
  }
}

function blockerStage(p: PartReadiness, buildDate: string): string {
  if (p.bom_status !== "approved") return "BOM not approved"
  if (p.po_id) {
    if (p.awaiting_approval) return "PO awaiting approval"
    return p.promised_date && p.promised_date > buildDate
      ? "PO late"
      : "PO on the way"
  }
  if (p.qty_in_qc > 0) return "In quality check"
  return "PO not raised"
}

/* ------------------------------------------------------------------ *
 * Month score
 * ------------------------------------------------------------------ */

export function scoreMonth(ds: Dataset, opts: ScoreOptions): MonthScore {
  const idx = buildIndexes(ds)
  const params: ScoreParams = { ...DEFAULT_PARAMS, ...opts.params }
  const { asOf, month } = opts
  const planStatus = opts.planStatus ?? "final"

  const monthLines = ds.productionPlan.filter(
    (p) =>
      p.build_date.startsWith(month) &&
      (planStatus === "all" || p.plan_status === planStatus)
  )

  const state = buildAsOfState(ds, idx, asOf, opts.overrides)
  const builtAllocated = allocateBuiltByPlanLine(ds, asOf)
  const owners = ownershipLookup(ds, idx)

  // Total need per RM across this month's plan, for sharing free stock.
  const totalNeed = new Map<string, number>()
  for (const line of monthLines) {
    const bom = idx.bomByFg.get(line.fg_code) ?? []
    for (const b of bom) {
      totalNeed.set(
        b.rm_code,
        (totalNeed.get(b.rm_code) ?? 0) + b.qty_per_fg * line.planned_qty
      )
    }
  }

  const builds: BuildReadiness[] = []

  for (const line of monthLines) {
    const so = idx.soById.get(line.so_id)
    const customer = so ? idx.customerById.get(so.customer_id) : undefined
    const product = idx.productByCode.get(line.fg_code)
    const { price: unitPrice, source: priceSource } = priceFor(
      idx,
      line.so_id,
      line.fg_code
    )
    const value = unitPrice * line.planned_qty
    const alreadyBuilt = builtAllocated.get(line.plan_line_id) ?? 0

    const bom = idx.bomByFg.get(line.fg_code) ?? []
    const parts: PartReadiness[] = []

    for (const b of bom) {
      const qtyNeeded = b.qty_per_fg * line.planned_qty
      const rmName = idx.productByCode.get(b.rm_code)?.name ?? b.rm_code

      // --- free-issue consumable: never on a PO, replenished in stores ---
      if (state.replenished.has(b.rm_code)) {
        const reason = "Free-issue, replenished in stores"
        parts.push({
          rm_code: b.rm_code,
          rm_name: rmName,
          qty_needed: qtyNeeded,
          qty_on_hand: qtyNeeded,
          qty_on_order: 0,
          qty_on_order_in_time: 0,
          qty_in_qc: 0,
          replenished: true,
          awaiting_approval: false,
          bom_status: b.bom_status,
          coverage: 1,
          readiness: 1,
          reason,
          vendor_id: null,
          vendor_name: null,
          po_id: null,
          promised_date: null,
          buyer_name: null,
          unit_price: 0,
        })
        continue
      }

      // --- stock: held for this order + proportional share of free stock ---
      const alloc = state.soStock.get(b.rm_code)?.get(line.so_id) ?? 0
      const freeTotal = state.freeStock.get(b.rm_code) ?? 0
      const needTotal = totalNeed.get(b.rm_code) ?? qtyNeeded
      const freeShare = needTotal > 0 ? (freeTotal * qtyNeeded) / needTotal : 0
      const onHand = Math.min(qtyNeeded, alloc + freeShare)
      const inQc = Math.min(
        Math.max(0, qtyNeeded - onHand),
        state.pendingQc.get(b.rm_code)?.get(line.so_id) ?? 0
      )

      // --- on order: approved POs for THIS sales order, outstanding as-of ---
      let onOrder = 0
      let onOrderInTime = 0
      let bestPo: {
        po_id: string
        vendor_id: string
        vendor_name: string | null
        buyer_name: string | null
        promised_date: string | null
        unit_price: number
      } | null = null
      // A PO raised for this order and part but not yet approved.
      let pendingPo: {
        po_id: string
        vendor_id: string
        vendor_name: string | null
        buyer_name: string | null
        created_at: string
      } | null = null

      for (const pol of idx.poLinesByRm.get(b.rm_code) ?? []) {
        const po = idx.poById.get(pol.po_id)
        if (!po || po.so_id !== line.so_id) continue
        if (po.created_at > asOf) continue
        const outstanding = state.outstandingByLine.get(pol.po_line_id) ?? 0
        if (outstanding <= 0) continue

        if (!po.approved_at || po.approved_at > asOf) {
          if (!pendingPo || po.created_at < pendingPo.created_at) {
            pendingPo = {
              po_id: po.po_id,
              vendor_id: po.vendor_id,
              vendor_name: idx.vendorById.get(po.vendor_id)?.name ?? null,
              buyer_name:
                idx.personById.get(po.buyer_id)?.name ??
                owners.usualBuyerName(b.rm_code),
              created_at: po.created_at,
            }
          }
          continue
        }

        const promised =
          opts.overrides?.poDateOverrides?.[pol.po_line_id] ??
          opts.overrides?.poDateOverridesByPo?.[po.po_id] ??
          pol.promised_date
        onOrder += outstanding
        if (promised <= line.build_date) onOrderInTime += outstanding
        if (!bestPo || promised < (bestPo.promised_date ?? "9999")) {
          bestPo = {
            po_id: po.po_id,
            vendor_id: po.vendor_id,
            vendor_name: idx.vendorById.get(po.vendor_id)?.name ?? null,
            buyer_name: idx.personById.get(po.buyer_id)?.name ?? null,
            promised_date: promised || null,
            unit_price: pol.unit_price,
          }
        }
      }

      const coverage = qtyNeeded > 0 ? clamp(onHand / qtyNeeded, 0, 1) : 1
      const shortfall = Math.max(0, qtyNeeded - onHand)

      let readiness: number
      let reason: string

      if (shortfall <= 0) {
        readiness = 1
        reason = "In stock"
      } else {
        const rel = bestPo
          ? clamp(
              state.reliability.get(bestPo.vendor_id) ?? 0.75,
              params.minReliability,
              1
            )
          : 1

        const inTimeQty = Math.min(shortfall, onOrderInTime)
        const lateQty = Math.min(
          shortfall - inTimeQty,
          Math.max(0, onOrder - onOrderInTime)
        )
        const qcQty = Math.min(shortfall - inTimeQty - lateQty, inQc)

        const incoming =
          (inTimeQty / shortfall) * rel * params.inTimePromiseConfidence +
          (lateQty / shortfall) * rel * params.latePromiseConfidence +
          (qcQty / shortfall) * params.qcPendingConfidence

        readiness = coverage + (1 - coverage) * clamp(incoming, 0, 1)
        if (!bestPo && inQc <= 0) readiness *= params.noPoPenalty

        const bits: string[] = []
        if (bestPo && inTimeQty > 0) {
          bits.push(`on order, promised ${bestPo.promised_date ?? "unknown"}`)
        }
        if (lateQty > 0 && bestPo) {
          bits.push(`PO promised ${bestPo.promised_date ?? "unknown"}, after build`)
        }
        if (qcQty > 0) bits.push(`${Math.round(inQc)} in quality check`)
        const awaiting = !bestPo && pendingPo ? pendingPo : null
        if (!bestPo && awaiting && inQc > 0) {
          reason = `Short ${Math.round(shortfall)} — ${awaiting.po_id} awaiting approval; ${Math.round(inQc)} in quality check`
        } else if (!bestPo && awaiting) {
          reason = `Short ${Math.round(shortfall)} — ${awaiting.po_id} awaiting approval`
        } else if (!bestPo && inQc > 0) {
          reason = `In quality check — ${Math.round(shortfall)} short`
        } else if (!bestPo) {
          reason = `Short ${Math.round(shortfall)} — nothing on order`
        } else if (inTimeQty >= shortfall) {
          reason = `On order, promised ${bestPo.promised_date ?? "unknown"}`
        } else {
          reason = `Short ${Math.round(shortfall)} — ${bits.join("; ")}`
        }
      }

      if (b.bom_status !== "approved") {
        readiness *= params.pendingBomPenalty
        reason =
          reason === "In stock"
            ? "BOM not approved"
            : `${reason}; BOM not approved`
      }

      parts.push({
        rm_code: b.rm_code,
        rm_name: rmName,
        qty_needed: qtyNeeded,
        qty_on_hand: onHand,
        qty_on_order: onOrder,
        qty_on_order_in_time: onOrderInTime,
        qty_in_qc: inQc,
        replenished: false,
        awaiting_approval: !bestPo && !!pendingPo,
        bom_status: b.bom_status,
        coverage,
        readiness: clamp(readiness, 0, 1),
        reason,
        // With no PO yet, still show the usual supplier and buyer for this
        // part so the chase list names a person and a company.
        vendor_id: bestPo?.vendor_id ?? pendingPo?.vendor_id ?? owners.usualVendorId(b.rm_code),
        vendor_name:
          bestPo?.vendor_name ??
          pendingPo?.vendor_name ??
          owners.usualVendorName(b.rm_code),
        po_id: bestPo?.po_id ?? pendingPo?.po_id ?? null,
        promised_date: bestPo?.promised_date ?? null,
        buyer_name:
          bestPo?.buyer_name ?? pendingPo?.buyer_name ?? owners.usualBuyerName(b.rm_code),
        unit_price: bestPo?.unit_price ?? 0,
      })
    }

    let readiness = 1
    let blocking: PartReadiness | null = null
    if (parts.length > 0) {
      const sorted = [...parts].sort((a, b) => a.readiness - b.readiness)
      blocking = sorted[0]
      const avg = parts.reduce((s, p) => s + p.readiness, 0) / parts.length
      readiness =
        params.bottleneckWeight * sorted[0].readiness +
        (1 - params.bottleneckWeight) * avg
    }

    // Units already built (actuals knowable on as-of) are certain.
    if (alreadyBuilt >= line.planned_qty) {
      readiness = 1
    } else if (alreadyBuilt > 0) {
      readiness = Math.max(readiness, alreadyBuilt / line.planned_qty)
    }
    readiness = clamp(readiness, 0, 1)

    const status: BuildReadiness["status"] =
      alreadyBuilt >= line.planned_qty
        ? "done"
        : alreadyBuilt > 0
        ? "partial"
        : readiness >= 0.9
        ? "ready"
        : readiness >= 0.6
        ? "at_risk"
        : "blocked"

    builds.push({
      plan_line_id: line.plan_line_id,
      so_id: line.so_id,
      customer_name: customer?.name ?? line.so_id,
      fg_code: line.fg_code,
      fg_name: product?.name ?? line.fg_code,
      build_date: line.build_date,
      planned_qty: line.planned_qty,
      unit_price: unitPrice,
      price_source: priceSource,
      value,
      readiness,
      status,
      already_built: alreadyBuilt,
      blocking_part: blocking,
      parts,
    })
  }

  // --- aggregates ---
  const valueTotal = builds.reduce((s, b) => s + b.value, 0)
  const expectedValue = builds.reduce((s, b) => s + b.value * b.readiness, 0)
  const score = valueTotal > 0 ? expectedValue / valueTotal : 0

  const plannedUnits = builds.reduce((s, b) => s + b.planned_qty, 0)
  const expectedUnits = builds.reduce((s, b) => s + b.planned_qty * b.readiness, 0)

  const byDayMap = new Map<string, BuildReadiness[]>()
  for (const b of builds) {
    const arr = byDayMap.get(b.build_date) ?? []
    arr.push(b)
    byDayMap.set(b.build_date, arr)
  }
  const byDay: DayScore[] = Array.from(byDayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, bs]) => {
      const vt = bs.reduce((s, b) => s + b.value, 0)
      const ev = bs.reduce((s, b) => s + b.value * b.readiness, 0)
      return {
        date,
        score: vt > 0 ? ev / vt : 0,
        value_total: vt,
        value_at_risk: vt - ev,
        builds: bs.length,
        ready_builds: bs.filter((b) => b.readiness >= 0.9).length,
      }
    })

  // --- blockers, ranked by the rupee gain if fixed ---
  // For each short part, ask: if this one part were fully covered, how much
  // would this build's readiness rise? That marginal gain is the value the
  // action unlocks — it is exact for a single bottleneck and naturally small
  // for a non-binding part (the score only counts 30% of the average part).
  const blockerMap = new Map<string, Blocker>()

  for (const b of builds) {
    if (b.readiness >= 0.995) continue
    const n = b.parts.length
    if (n === 0) continue
    const builtFloor =
      b.already_built >= b.planned_qty
        ? 1
        : b.already_built > 0
        ? b.already_built / b.planned_qty
        : 0
    const sumAll = b.parts.reduce((s, p) => s + p.readiness, 0)

    for (const p of b.parts) {
      if (p.readiness >= 0.995) continue
      let minOther = 1
      for (const q of b.parts) {
        if (q !== p && q.readiness < minOther) minOther = q.readiness
      }
      const newAvg = (sumAll - p.readiness + 1) / n
      let newReadiness =
        params.bottleneckWeight * minOther +
        (1 - params.bottleneckWeight) * newAvg
      if (builtFloor > 0) newReadiness = Math.max(newReadiness, builtFloor)
      newReadiness = clamp(newReadiness, 0, 1)
      const gain = b.value * Math.max(0, newReadiness - b.readiness)
      if (gain <= 0.005) continue

      const stage = blockerStage(p, b.build_date)
      const key = `${p.rm_code}|${stage}|${p.po_id ?? ""}`
      const short = Math.max(0, p.qty_needed - p.qty_on_hand)
      const owner =
        stage === "BOM not approved"
          ? owners.npdHeadName
          : stage === "In quality check"
          ? owners.qualityHeadName
          : p.buyer_name ?? owners.usualBuyerName(p.rm_code) ?? owners.purchaseHeadName
      const existing = blockerMap.get(key)
      if (existing) {
        existing.builds_affected += 1
        existing.value_at_risk += gain
        existing.gain_if_fixed += gain
        existing.qty_short = Math.min(existing.qty_short, short)
        if (b.build_date < existing.build_date) existing.build_date = b.build_date
      } else {
        blockerMap.set(key, {
          rm_code: p.rm_code,
          rm_name: p.rm_name,
          stage,
          reason: p.reason,
          builds_affected: 1,
          value_at_risk: gain,
          owner,
          vendor_name: p.vendor_name,
          po_id: p.po_id,
          gain_if_fixed: gain,
          qty_short: short,
          build_date: b.build_date,
        })
      }
    }
  }

  const topBlockers: Blocker[] = Array.from(blockerMap.values())
    .sort((a, b) => b.gain_if_fixed - a.gain_if_fixed)
    .slice(0, 15)

  return {
    month,
    as_of: asOf,
    score,
    planned_units: plannedUnits,
    expected_units: expectedUnits,
    value_total: valueTotal,
    value_at_risk: valueTotal - expectedValue,
    builds_total: builds.length,
    builds_ready: builds.filter((b) => b.readiness >= 0.9).length,
    by_day: byDay,
    top_blockers: topBlockers,
    builds,
  }
}

/* ------------------------------------------------------------------ *
 * Back-test: run the score as of a past date, then compare it with
 * what was actually built during that plan month.
 * ------------------------------------------------------------------ */

export type BacktestResult = {
  as_of: string
  month: string
  /** Value-weighted readiness predicted as of the back-test date. */
  predicted_score: number
  /**
   * Share of the month's plan value actually built inside the month.
   * Actuals are only known per order-product, so each order-product's
   * in-month output is capped at its plan quantity for this month.
   */
  actual_score: number
  /** actual_score − predicted_score. Positive = under-predicted. */
  gap: number
  /** Latest date any data in the dataset speaks to (e.g. 2026-12-15). */
  observed_through: string
  /** True when the month runs past observed_through (built so far, not final). */
  in_progress: boolean
  planned_value: number
  predicted_value: number
  actual_value: number
  plan_units: number
  /** Units of this month's plan built during the month. */
  built_in_month_units: number
  /** Everything booked in the month, including finishing older orders. */
  total_output_units: number
  total_output_value: number
  /** Output in the month that belongs to earlier months' plans. */
  prior_plan_units: number
  prior_plan_value: number
  /** Units of this month's plan that were built after month end (so far). */
  slipped_units: number
  slipped_value: number
  builds: {
    so_id: string
    fg_code: string
    fg_name: string
    build_date: string
    planned_qty: number
    built_qty: number
    predicted: number
    actual: number
    value: number
  }[]
  by_day: {
    date: string
    predicted: number
    actual: number
    planned_value: number
  }[]
  notes: string[]
}

function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number)
  const last = new Date(y, m, 0).getDate()
  return `${month}-${String(last).padStart(2, "0")}`
}

function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  })
}

/** Latest day any data in this dataset speaks to ("today" in the data). */
function observedThrough(ds: Dataset, idx: Indexes): string {
  let max = ""
  for (const d of idx.snapshotDates) if (d > max) max = d
  for (const a of ds.productionActuals) if (a.build_date > max) max = a.build_date
  for (const r of ds.receipts) {
    const g = r.grn_date ?? r.gate_date
    if (g && g > max) max = g
  }
  for (const qc of ds.qualityChecks) {
    const d = qc.checked_at?.slice(0, 10)
    if (d && d > max) max = d
  }
  return max
}

export function backtest(
  ds: Dataset,
  asOf: string,
  month: string,
  params?: Partial<ScoreParams>
): BacktestResult {
  const idx = buildIndexes(ds)
  const scored = scoreMonth(ds, { asOf, month, params, planStatus: "final" })
  const first = `${month}-01`
  const last = monthEnd(month)

  // Actuals grouped three ways: in the month, after the month, and all dates.
  const inMonthByKey = new Map<string, number>()
  const afterMonthByKey = new Map<string, number>()
  let totalOutputUnits = 0
  let totalOutputValue = 0
  let priorPlanUnits = 0
  let priorPlanValue = 0

  // Which plan month(s) each SO × FG belongs to (for classifying output).
  const planMonthsByKey = new Map<string, Set<string>>()
  for (const p of ds.productionPlan) {
    if (p.plan_status !== "final") continue
    const k = `${p.so_id}|${p.fg_code}`
    const s = planMonthsByKey.get(k) ?? new Set<string>()
    s.add(p.build_date.slice(0, 7))
    planMonthsByKey.set(k, s)
  }

  for (const a of ds.productionActuals) {
    const k = `${a.so_id}|${a.fg_code}`
    if (a.build_date >= first && a.build_date <= last) {
      inMonthByKey.set(k, (inMonthByKey.get(k) ?? 0) + a.built_qty)
      totalOutputUnits += a.built_qty
      const { price } = priceFor(idx, a.so_id, a.fg_code)
      totalOutputValue += a.built_qty * price
      const months = planMonthsByKey.get(k)
      const isForEarlierPlan = months
        ? Array.from(months).some((m) => m < month)
        : false
      if (isForEarlierPlan) {
        priorPlanUnits += a.built_qty
        priorPlanValue += a.built_qty * price
      }
    } else if (a.build_date > last) {
      afterMonthByKey.set(k, (afterMonthByKey.get(k) ?? 0) + a.built_qty)
    }
  }

  // Group the month's plan lines by SO × FG. Actuals are reported for the
  // order-product, not per daily plan line, so fulfilment is capped at the
  // plan quantity for the month and spread over the key's lines oldest first.
  type KeyGroup = {
    planQty: number
    value: number
    built: number
    lines: BuildReadiness[]
  }
  const groups = new Map<string, KeyGroup>()
  for (const b of scored.builds) {
    const k = `${b.so_id}|${b.fg_code}`
    const g = groups.get(k) ?? { planQty: 0, value: 0, built: 0, lines: [] }
    g.planQty += b.planned_qty
    g.value += b.value
    g.lines.push(b)
    groups.set(k, g)
  }

  const builtByLine = new Map<string, number>()
  let builtInMonthUnits = 0
  let slippedUnits = 0
  let slippedValue = 0

  for (const [k, g] of groups) {
    const inMonth = Math.min(g.planQty, inMonthByKey.get(k) ?? 0)
    const after = Math.min(g.planQty - inMonth, afterMonthByKey.get(k) ?? 0)
    g.built = inMonth
    builtInMonthUnits += inMonth
    slippedUnits += after
    slippedValue += after * (g.planQty > 0 ? g.value / g.planQty : 0)

    let remaining = inMonth
    const lines = [...g.lines].sort(
      (a, b) =>
        a.build_date.localeCompare(b.build_date) ||
        a.plan_line_id.localeCompare(b.plan_line_id)
    )
    for (const l of lines) {
      const take = Math.min(remaining, l.planned_qty)
      builtByLine.set(l.plan_line_id, take)
      remaining -= take
    }
  }

  let plannedValue = 0
  let actualValue = 0
  const byDayMap = new Map<string, { planned: number; actual: number }>()
  const buildRows: BacktestResult["builds"] = []

  for (const b of scored.builds) {
    plannedValue += b.value
    const built = builtByLine.get(b.plan_line_id) ?? 0
    const fulfil = b.planned_qty > 0 ? clamp(built / b.planned_qty, 0, 1) : 0
    actualValue += b.value * fulfil

    const day = byDayMap.get(b.build_date) ?? { planned: 0, actual: 0 }
    day.planned += b.value
    day.actual += b.value * fulfil
    byDayMap.set(b.build_date, day)

    buildRows.push({
      so_id: b.so_id,
      fg_code: b.fg_code,
      fg_name: b.fg_name,
      build_date: b.build_date,
      planned_qty: b.planned_qty,
      built_qty: built,
      predicted: b.readiness,
      actual: fulfil,
      value: b.value,
    })
  }

  const predicted = scored.score
  const actual = plannedValue > 0 ? actualValue / plannedValue : 0
  const gap = actual - predicted

  const byDay = Array.from(byDayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => {
      const dayScore = scored.by_day.find((d) => d.date === date)
      return {
        date,
        predicted: dayScore?.score ?? 0,
        actual: v.planned > 0 ? v.actual / v.planned : 0,
        planned_value: v.planned,
      }
    })

  const pct = (n: number) => `${Math.round(n * 100)}%`
  const seenThrough = observedThrough(ds, idx) || last
  const inProgress = last >= seenThrough
  const hasSnapshot = idx.snapshotDates.some((d) => d <= asOf)
  const label = monthLabel(month)
  const notes: string[] = []

  if (!hasSnapshot) {
    notes.push(
      `Cold start: no inventory snapshot exists on or before ${asOf} (the first is ${
        idx.snapshotDates[0] ?? "missing"
      }), so stock on hand is counted as zero. Read this gap as missing history, not as a calibration miss.`
    )
  }

  if (inProgress) {
    notes.push(
      `${label} is still in progress: actuals only run through ${seenThrough}. So far ${pct(
        actual
      )} of the plan value has been built against ${pct(
        predicted
      )} predicted for the full month. Judge the gap after ${last}.`
    )
  } else if (Math.abs(gap) <= 0.05) {
    notes.push(
      `Well calibrated: predicted ${pct(predicted)} and actual ${pct(
        actual
      )} are within 5 points.`
    )
  } else if (gap > 0) {
    notes.push(
      `Under-predicted by ${Math.round(
        gap * 100
      )} points: builds came through faster than the part picture on ${asOf} suggested.`
    )
  } else {
    notes.push(
      `Over-predicted by ${Math.round(
        -gap * 100
      )} points: some builds that looked ready on ${asOf} did not get built in ${label}.`
    )
  }

  notes.push(
    `${
      inProgress ? `Booked so far in ${label}` : `What was built in ${label}`
    }: ${Math.round(totalOutputUnits).toLocaleString("en-IN")} units worth ${formatCrore(
      totalOutputValue
    )} — ${pct(
      plannedValue > 0 ? totalOutputValue / plannedValue : 0
    )} of the month's plan value. Of that, ${Math.round(
      priorPlanUnits
    ).toLocaleString("en-IN")} units (${formatCrore(
      priorPlanValue
    )}) were finishing earlier months' orders.`
  )

  if (slippedUnits > 0 && !inProgress) {
    notes.push(
      `A further ${Math.round(
        slippedUnits
      ).toLocaleString("en-IN")} units of the ${label} plan (${formatCrore(
        slippedValue
      )}) were built after ${last}, so they count as late, not on time.`
    )
  }
  if (asOf > first) {
    notes.push(
      `This run looks back from ${asOf}, not the start of the month. Only data dated on or before ${asOf} was used.`
    )
  }

  return {
    as_of: asOf,
    month,
    predicted_score: predicted,
    actual_score: actual,
    gap,
    observed_through: seenThrough,
    in_progress: inProgress,
    planned_value: plannedValue,
    predicted_value: predicted * plannedValue,
    actual_value: actualValue,
    plan_units: scored.planned_units,
    built_in_month_units: builtInMonthUnits,
    total_output_units: totalOutputUnits,
    total_output_value: totalOutputValue,
    prior_plan_units: priorPlanUnits,
    prior_plan_value: priorPlanValue,
    slipped_units: slippedUnits,
    slipped_value: slippedValue,
    builds: buildRows,
    by_day: byDay,
    notes,
  }
}

function formatCrore(v: number): string {
  if (Math.abs(v) >= 1_00_00_000) return `₹${(v / 1_00_00_000).toFixed(2)} Cr`
  if (Math.abs(v) >= 1_00_000) return `₹${(v / 1_00_000).toFixed(1)} L`
  return `₹${Math.round(v).toLocaleString("en-IN")}`
}
