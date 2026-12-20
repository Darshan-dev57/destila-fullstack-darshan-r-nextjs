import fs from "fs"
import path from "path"
import Database from "better-sqlite3"
import { parseCsvObjects } from "./csv"
import type { Dataset } from "./data"
import type {
  BomLine,
  Customer,
  InventorySnapshot,
  Person,
  Product,
  ProductionActual,
  ProductionPlan,
  PurchaseOrder,
  PurchaseOrderLine,
  QualityCheck,
  Receipt,
  SalesOrder,
  SalesOrderLine,
  ValueChainRow,
  Vendor,
} from "./types"

/**
 * SQLite persistence layer.
 *
 * The CSV files stay the source of truth for this take-home (they live in
 * src/data, outside the repo). On first run, or whenever a CSV changes, they
 * are loaded into var/destila.sqlite in one transaction. Every page and API
 * route then reads through this database rather than re-parsing CSVs.
 *
 * Swapping to Postgres means replacing this file's driver/queries; the
 * scoring engine only ever sees the Dataset object returned below.
 */

const DATA_DIR = path.join(process.cwd(), "src", "data")
const TABLES_DIR = path.join(DATA_DIR, "tables")
const DB_PATH =
  process.env.DESTILA_DB_PATH ?? path.join(process.cwd(), "var", "destila.sqlite")

const CSV_FILES = [
  "sales_orders.csv",
  "sales_order_lines.csv",
  "production_plan.csv",
  "production_actuals.csv",
  "products.csv",
  "bom.csv",
  "purchase_orders.csv",
  "purchase_order_lines.csv",
  "receipts.csv",
  "quality_checks.csv",
  "inventory_snapshots.csv",
  "customers.csv",
  "vendors.csv",
  "people.csv",
] as const

const BONUS_FILE = path.join(DATA_DIR, "bonus", "value_chain_inbox.csv")

type Db = Database.Database

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sales_orders (
  so_id TEXT PRIMARY KEY, customer_id TEXT NOT NULL, created_at TEXT NOT NULL,
  due_date TEXT NOT NULL, salesperson_id TEXT NOT NULL, status TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sales_order_lines (
  so_line_id TEXT PRIMARY KEY, so_id TEXT NOT NULL, fg_code TEXT NOT NULL,
  qty REAL NOT NULL, unit_price REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS production_plan (
  plan_line_id TEXT PRIMARY KEY, plan_version TEXT NOT NULL, plan_status TEXT NOT NULL,
  build_date TEXT NOT NULL, so_id TEXT NOT NULL, fg_code TEXT NOT NULL, planned_qty REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS production_actuals (
  id INTEGER PRIMARY KEY AUTOINCREMENT, build_date TEXT NOT NULL, so_id TEXT NOT NULL,
  fg_code TEXT NOT NULL, built_qty REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS products (
  product_code TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL,
  category TEXT NOT NULL, uom TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bom (
  fg_code TEXT NOT NULL, rm_code TEXT NOT NULL, qty_per_fg REAL NOT NULL,
  bom_version TEXT NOT NULL, bom_status TEXT NOT NULL,
  PRIMARY KEY (fg_code, rm_code, bom_version)
);
CREATE TABLE IF NOT EXISTS purchase_orders (
  po_id TEXT PRIMARY KEY, vendor_id TEXT NOT NULL, buyer_id TEXT NOT NULL,
  so_id TEXT NOT NULL, created_at TEXT NOT NULL, approved_at TEXT, currency TEXT NOT NULL,
  status TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS purchase_order_lines (
  po_line_id TEXT PRIMARY KEY, po_id TEXT NOT NULL, rm_code TEXT NOT NULL, qty REAL NOT NULL,
  unit_price REAL NOT NULL, promised_date TEXT NOT NULL, qty_received REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS receipts (
  receipt_id TEXT PRIMARY KEY, po_line_id TEXT NOT NULL, gate_date TEXT, grn_date TEXT,
  qty REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS quality_checks (
  receipt_id TEXT PRIMARY KEY, checked_at TEXT NOT NULL, qty_passed REAL NOT NULL,
  qty_rejected REAL NOT NULL, checked_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS inventory_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT, snapshot_date TEXT NOT NULL, rm_code TEXT NOT NULL,
  so_id TEXT, qty_usable REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS customers (
  customer_id TEXT PRIMARY KEY, name TEXT NOT NULL, segment TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS vendors (
  vendor_id TEXT PRIMARY KEY, name TEXT NOT NULL, country TEXT NOT NULL, lane TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS people (
  person_id TEXT PRIMARY KEY, name TEXT NOT NULL, department TEXT NOT NULL, role TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS value_chain_inbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT, customer TEXT NOT NULL, so_id TEXT NOT NULL,
  so_due_date TEXT NOT NULL, so_value REAL NOT NULL, fg_code TEXT NOT NULL, fg_name TEXT NOT NULL,
  build_date TEXT NOT NULL, planned_qty REAL NOT NULL, value_at_risk REAL NOT NULL,
  rm_code TEXT NOT NULL, rm_name TEXT NOT NULL, qty_needed REAL NOT NULL, qty_usable REAL NOT NULL,
  stage TEXT NOT NULL, owner TEXT NOT NULL, days_in_stage REAL NOT NULL, root_cause TEXT NOT NULL,
  severity TEXT NOT NULL, vendor TEXT NOT NULL, po_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_plan_month ON production_plan (build_date, plan_status);
CREATE INDEX IF NOT EXISTS idx_actuals_date ON production_actuals (build_date);
CREATE INDEX IF NOT EXISTS idx_po_lines_rm ON purchase_order_lines (rm_code);
CREATE INDEX IF NOT EXISTS idx_receipts_line ON receipts (po_line_id);
CREATE INDEX IF NOT EXISTS idx_qc_receipt ON quality_checks (receipt_id);
CREATE INDEX IF NOT EXISTS idx_inventory_date ON inventory_snapshots (snapshot_date);
`

const num = (v: string | undefined): number => {
  if (v === undefined || v === null || v === "") return 0
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
const nullable = (v: string | undefined): string | null =>
  v === undefined || v === "" ? null : v
const notNull = (v: string | undefined): string => v ?? ""

function readTable(name: string): Record<string, string>[] {
  const p = path.join(TABLES_DIR, name)
  if (!fs.existsSync(p)) {
    throw new Error(
      `Destila data file not found: ${p}. Copy the CSV files into src/data/tables/ (and value_chain_inbox.csv into src/data/bonus/), then restart.`
    )
  }
  return parseCsvObjects(fs.readFileSync(p, "utf-8"))
}

/** Fingerprint of the CSV files, so edits trigger a reseed. */
function sourceSignature(): string {
  const parts: string[] = []
  for (const f of CSV_FILES) {
    const p = path.join(TABLES_DIR, f)
    const st = fs.existsSync(p) ? fs.statSync(p) : null
    parts.push(st ? `${f}:${st.size}:${Math.round(st.mtimeMs)}` : `${f}:missing`)
  }
  const b = fs.existsSync(BONUS_FILE) ? fs.statSync(BONUS_FILE) : null
  parts.push(b ? `bonus:${b.size}:${Math.round(b.mtimeMs)}` : "bonus:missing")
  return parts.join("|")
}

const getDb = (() => {
  let cached: Db | null = null
  return (): Db => {
    if (cached) return cached
    const g = globalThis as unknown as { __destilaDb?: Db }
    if (g.__destilaDb) {
      cached = g.__destilaDb
      return cached
    }
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true })
    const db = new Database(DB_PATH)
    db.pragma("journal_mode = WAL")
    db.exec(SCHEMA)
    cached = db
    g.__destilaDb = db
    return db
  }
})()

function seed(db: Db): void {
  const signature = sourceSignature()

  const salesOrders = readTable("sales_orders.csv")
  const salesOrderLines = readTable("sales_order_lines.csv")
  const productionPlan = readTable("production_plan.csv")
  const productionActuals = readTable("production_actuals.csv")
  const products = readTable("products.csv")
  const bom = readTable("bom.csv")
  const purchaseOrders = readTable("purchase_orders.csv")
  const purchaseOrderLines = readTable("purchase_order_lines.csv")
  const receipts = readTable("receipts.csv")
  const qualityChecks = readTable("quality_checks.csv")
  const inventory = readTable("inventory_snapshots.csv")
  const customers = readTable("customers.csv")
  const vendors = readTable("vendors.csv")
  const people = readTable("people.csv")
  const valueChain = fs.existsSync(BONUS_FILE)
    ? parseCsvObjects(fs.readFileSync(BONUS_FILE, "utf-8"))
    : []

  // The only rows with duplicate ids are 5 identical PO lines. Keep the
  // first occurrence of each po_line_id so quantities are not doubled.
  const seenPoLines = new Set<string>()
  const poLines = purchaseOrderLines.filter((r) => {
    const id = notNull(r.po_line_id)
    if (seenPoLines.has(id)) return false
    seenPoLines.add(id)
    return true
  })

  const insertAll = db.transaction(() => {
    db.exec(`
      DELETE FROM sales_orders; DELETE FROM sales_order_lines; DELETE FROM production_plan;
      DELETE FROM production_actuals; DELETE FROM products; DELETE FROM bom;
      DELETE FROM purchase_orders; DELETE FROM purchase_order_lines; DELETE FROM receipts;
      DELETE FROM quality_checks; DELETE FROM inventory_snapshots; DELETE FROM customers;
      DELETE FROM vendors; DELETE FROM people; DELETE FROM value_chain_inbox;
      DELETE FROM sqlite_sequence WHERE name IN ('production_actuals','inventory_snapshots','value_chain_inbox');
    `)

    const insSO = db.prepare(
      "INSERT INTO sales_orders (so_id, customer_id, created_at, due_date, salesperson_id, status) VALUES (?, ?, ?, ?, ?, ?)"
    )
    for (const r of salesOrders)
      insSO.run(r.so_id, r.customer_id, r.created_at, r.due_date, r.salesperson_id, r.status)

    const insSOL = db.prepare(
      "INSERT INTO sales_order_lines (so_line_id, so_id, fg_code, qty, unit_price) VALUES (?, ?, ?, ?, ?)"
    )
    for (const r of salesOrderLines)
      insSOL.run(r.so_line_id, r.so_id, r.fg_code, num(r.qty), num(r.unit_price))

    const insPlan = db.prepare(
      "INSERT INTO production_plan (plan_line_id, plan_version, plan_status, build_date, so_id, fg_code, planned_qty) VALUES (?, ?, ?, ?, ?, ?, ?)"
    )
    for (const r of productionPlan)
      insPlan.run(
        r.plan_line_id,
        r.plan_version,
        r.plan_status,
        r.build_date,
        r.so_id,
        r.fg_code,
        num(r.planned_qty)
      )

    const insActual = db.prepare(
      "INSERT INTO production_actuals (build_date, so_id, fg_code, built_qty) VALUES (?, ?, ?, ?)"
    )
    for (const r of productionActuals)
      insActual.run(r.build_date, r.so_id, r.fg_code, num(r.built_qty))

    const insProduct = db.prepare(
      "INSERT INTO products (product_code, name, type, category, uom) VALUES (?, ?, ?, ?, ?)"
    )
    for (const r of products)
      insProduct.run(r.product_code, r.name, r.type, r.category, r.uom)

    const insBom = db.prepare(
      "INSERT INTO bom (fg_code, rm_code, qty_per_fg, bom_version, bom_status) VALUES (?, ?, ?, ?, ?)"
    )
    for (const r of bom)
      insBom.run(r.fg_code, r.rm_code, num(r.qty_per_fg), r.bom_version, r.bom_status)

    const insPo = db.prepare(
      "INSERT INTO purchase_orders (po_id, vendor_id, buyer_id, so_id, created_at, approved_at, currency, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    )
    for (const r of purchaseOrders)
      insPo.run(
        r.po_id,
        r.vendor_id,
        r.buyer_id,
        r.so_id,
        r.created_at,
        nullable(r.approved_at),
        r.currency,
        r.status
      )

    const insPol = db.prepare(
      "INSERT INTO purchase_order_lines (po_line_id, po_id, rm_code, qty, unit_price, promised_date, qty_received) VALUES (?, ?, ?, ?, ?, ?, ?)"
    )
    for (const r of poLines)
      insPol.run(
        r.po_line_id,
        r.po_id,
        r.rm_code,
        num(r.qty),
        num(r.unit_price),
        r.promised_date,
        num(r.qty_received)
      )

    const insReceipt = db.prepare(
      "INSERT INTO receipts (receipt_id, po_line_id, gate_date, grn_date, qty) VALUES (?, ?, ?, ?, ?)"
    )
    for (const r of receipts)
      insReceipt.run(
        r.receipt_id,
        r.po_line_id,
        nullable(r.gate_date),
        nullable(r.grn_date),
        num(r.qty)
      )

    const insQc = db.prepare(
      "INSERT INTO quality_checks (receipt_id, checked_at, qty_passed, qty_rejected, checked_by) VALUES (?, ?, ?, ?, ?)"
    )
    for (const r of qualityChecks)
      insQc.run(
        r.receipt_id,
        r.checked_at,
        num(r.qty_passed),
        num(r.qty_rejected),
        r.checked_by
      )

    const insInv = db.prepare(
      "INSERT INTO inventory_snapshots (snapshot_date, rm_code, so_id, qty_usable) VALUES (?, ?, ?, ?)"
    )
    for (const r of inventory)
      insInv.run(r.snapshot_date, r.rm_code, nullable(r.so_id), num(r.qty_usable))

    const insCustomer = db.prepare(
      "INSERT INTO customers (customer_id, name, segment) VALUES (?, ?, ?)"
    )
    for (const r of customers) insCustomer.run(r.customer_id, r.name, r.segment)

    const insVendor = db.prepare(
      "INSERT INTO vendors (vendor_id, name, country, lane) VALUES (?, ?, ?, ?)"
    )
    for (const r of vendors) insVendor.run(r.vendor_id, r.name, r.country, r.lane)

    const insPerson = db.prepare(
      "INSERT INTO people (person_id, name, department, role) VALUES (?, ?, ?, ?)"
    )
    for (const r of people) insPerson.run(r.person_id, r.name, r.department, r.role)

    const insVc = db.prepare(
      `INSERT INTO value_chain_inbox (
        customer, so_id, so_due_date, so_value, fg_code, fg_name, build_date, planned_qty,
        value_at_risk, rm_code, rm_name, qty_needed, qty_usable, stage, owner, days_in_stage,
        root_cause, severity, vendor, po_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    for (const r of valueChain)
      insVc.run(
        r.customer,
        r.so_id,
        r.so_due_date,
        num(r.so_value),
        r.fg_code,
        r.fg_name,
        r.build_date,
        num(r.planned_qty),
        num(r.value_at_risk),
        r.rm_code,
        r.rm_name,
        num(r.qty_needed),
        num(r.qty_usable),
        r.stage,
        r.owner,
        num(r.days_in_stage),
        r.root_cause,
        r.severity,
        r.vendor,
        r.po_id
      )

    const setMeta = db.prepare(
      "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    )
    setMeta.run("source_signature", signature)
    setMeta.run("seeded_at", new Date().toISOString())
  })

  insertAll()
}

/** Seed on first run, or whenever the CSV fingerprint changes. */
function ensureSeeded(db: Db): void {
  const row = db.prepare("SELECT value FROM meta WHERE key = 'source_signature'").get() as
    | { value: string }
    | undefined
  if (row?.value === sourceSignature()) return
  seed(db)
}

/** Read the whole dataset from SQLite (seeding from CSVs when needed). */
export function loadDatasetFromDb(): Dataset {
  const db = getDb()
  ensureSeeded(db)

  const salesOrders = db
    .prepare("SELECT so_id, customer_id, created_at, due_date, salesperson_id, status FROM sales_orders ORDER BY so_id")
    .all() as SalesOrder[]
  const salesOrderLines = db
    .prepare("SELECT so_line_id, so_id, fg_code, qty, unit_price FROM sales_order_lines ORDER BY so_line_id")
    .all() as SalesOrderLine[]
  const productionPlan = db
    .prepare("SELECT plan_line_id, plan_version, plan_status, build_date, so_id, fg_code, planned_qty FROM production_plan ORDER BY plan_line_id")
    .all() as ProductionPlan[]
  const productionActuals = db
    .prepare("SELECT build_date, so_id, fg_code, built_qty FROM production_actuals ORDER BY id")
    .all() as ProductionActual[]
  const products = db
    .prepare("SELECT product_code, name, type, category, uom FROM products ORDER BY product_code")
    .all() as Product[]
  const bom = db
    .prepare("SELECT fg_code, rm_code, qty_per_fg, bom_version, bom_status FROM bom ORDER BY fg_code, rm_code")
    .all() as BomLine[]
  const purchaseOrders = db
    .prepare("SELECT po_id, vendor_id, buyer_id, so_id, created_at, approved_at, currency, status FROM purchase_orders ORDER BY po_id")
    .all() as PurchaseOrder[]
  const purchaseOrderLines = db
    .prepare("SELECT po_line_id, po_id, rm_code, qty, unit_price, promised_date, qty_received FROM purchase_order_lines ORDER BY po_line_id")
    .all() as PurchaseOrderLine[]
  const receipts = db
    .prepare("SELECT receipt_id, po_line_id, gate_date, grn_date, qty FROM receipts ORDER BY receipt_id")
    .all() as Receipt[]
  const qualityChecks = db
    .prepare("SELECT receipt_id, checked_at, qty_passed, qty_rejected, checked_by FROM quality_checks ORDER BY receipt_id")
    .all() as QualityCheck[]
  const inventory = db
    .prepare("SELECT snapshot_date, rm_code, so_id, qty_usable FROM inventory_snapshots ORDER BY id")
    .all() as InventorySnapshot[]
  const customers = db
    .prepare("SELECT customer_id, name, segment FROM customers ORDER BY customer_id")
    .all() as Customer[]
  const vendors = db
    .prepare("SELECT vendor_id, name, country, lane FROM vendors ORDER BY vendor_id")
    .all() as Vendor[]
  const people = db
    .prepare("SELECT person_id, name, department, role FROM people ORDER BY person_id")
    .all() as Person[]
  const valueChain = db
    .prepare(
      `SELECT customer, so_id, so_due_date, so_value, fg_code, fg_name, build_date, planned_qty,
       value_at_risk, rm_code, rm_name, qty_needed, qty_usable, stage, owner, days_in_stage,
       root_cause, severity, vendor, po_id FROM value_chain_inbox ORDER BY id`
    )
    .all() as ValueChainRow[]

  return {
    salesOrders,
    salesOrderLines,
    productionPlan,
    productionActuals,
    products,
    bom,
    purchaseOrders,
    purchaseOrderLines,
    receipts,
    qualityChecks,
    inventory,
    customers,
    vendors,
    people,
    valueChain,
  }
}

export function databasePath(): string {
  return DB_PATH
}
