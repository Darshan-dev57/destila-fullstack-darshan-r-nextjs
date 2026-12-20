import { loadDatasetFromDb } from "./db"
import type {
  SalesOrder,
  SalesOrderLine,
  ProductionPlan,
  ProductionActual,
  Product,
  BomLine,
  PurchaseOrder,
  PurchaseOrderLine,
  Receipt,
  QualityCheck,
  InventorySnapshot,
  Customer,
  Vendor,
  Person,
  ValueChainRow,
} from "./types"

export type Dataset = {
  salesOrders: SalesOrder[]
  salesOrderLines: SalesOrderLine[]
  productionPlan: ProductionPlan[]
  productionActuals: ProductionActual[]
  products: Product[]
  bom: BomLine[]
  purchaseOrders: PurchaseOrder[]
  purchaseOrderLines: PurchaseOrderLine[]
  receipts: Receipt[]
  qualityChecks: QualityCheck[]
  inventory: InventorySnapshot[]
  customers: Customer[]
  vendors: Vendor[]
  people: Person[]
  valueChain: ValueChainRow[]
}

let cache: Dataset | null = null

/**
 * Load every table once through the SQLite layer (which seeds itself from the
 * CSV files in src/data on first run) and memoise it for this server process.
 */
export function loadDataset(): Dataset {
  if (cache) return cache
  cache = loadDatasetFromDb()
  return cache
}

/** Lookup helpers used across the app. */
export function buildIndexes(ds: Dataset) {
  const productByCode = new Map(ds.products.map((p) => [p.product_code, p]))
  const customerById = new Map(ds.customers.map((c) => [c.customer_id, c]))
  const vendorById = new Map(ds.vendors.map((v) => [v.vendor_id, v]))
  const personById = new Map(ds.people.map((p) => [p.person_id, p]))
  const soById = new Map(ds.salesOrders.map((s) => [s.so_id, s]))
  const poById = new Map(ds.purchaseOrders.map((p) => [p.po_id, p]))
  const poLineById = new Map(ds.purchaseOrderLines.map((l) => [l.po_line_id, l]))
  const qcByReceipt = new Map<string, QualityCheck>()
  for (const qc of ds.qualityChecks) qcByReceipt.set(qc.receipt_id, qc)

  // SO line unit price per (so, fg)
  const priceBySoFg = new Map<string, number>()
  const pricesByFg = new Map<string, number[]>()
  for (const l of ds.salesOrderLines) {
    priceBySoFg.set(`${l.so_id}|${l.fg_code}`, l.unit_price)
    const arr = pricesByFg.get(l.fg_code) ?? []
    arr.push(l.unit_price)
    pricesByFg.set(l.fg_code, arr)
  }

  // Median price per FG, used only when a plan line has no matching SO line
  // (one case in the data: SO-128 | CH-60-BB, 800 units in December).
  const medianPriceByFg = new Map<string, number>()
  for (const [fg, prices] of pricesByFg) {
    const sorted = [...prices].sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    medianPriceByFg.set(
      fg,
      sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
    )
  }

  // BOM by fg
  const bomByFg = new Map<string, BomLine[]>()
  for (const b of ds.bom) {
    const arr = bomByFg.get(b.fg_code) ?? []
    arr.push(b)
    bomByFg.set(b.fg_code, arr)
  }

  // PO lines by rm
  const poLinesByRm = new Map<string, PurchaseOrderLine[]>()
  for (const l of ds.purchaseOrderLines) {
    const arr = poLinesByRm.get(l.rm_code) ?? []
    arr.push(l)
    poLinesByRm.set(l.rm_code, arr)
  }

  // Receipts by po line
  const receiptsByPoLine = new Map<string, Receipt[]>()
  for (const r of ds.receipts) {
    const arr = receiptsByPoLine.get(r.po_line_id) ?? []
    arr.push(r)
    receiptsByPoLine.set(r.po_line_id, arr)
  }

  // Inventory snapshots: group by date
  const snapshotDates = Array.from(new Set(ds.inventory.map((i) => i.snapshot_date))).sort()
  const inventoryByDate = new Map<string, InventorySnapshot[]>()
  for (const i of ds.inventory) {
    const arr = inventoryByDate.get(i.snapshot_date) ?? []
    arr.push(i)
    inventoryByDate.set(i.snapshot_date, arr)
  }

  return {
    productByCode,
    customerById,
    vendorById,
    personById,
    soById,
    poById,
    poLineById,
    qcByReceipt,
    priceBySoFg,
    medianPriceByFg,
    bomByFg,
    poLinesByRm,
    receiptsByPoLine,
    snapshotDates,
    inventoryByDate,
  }
}

export type Indexes = ReturnType<typeof buildIndexes>
