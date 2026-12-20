export type SalesOrder = {
  so_id: string
  customer_id: string
  created_at: string
  due_date: string
  salesperson_id: string
  status: string
}

export type SalesOrderLine = {
  so_line_id: string
  so_id: string
  fg_code: string
  qty: number
  unit_price: number
}

export type ProductionPlan = {
  plan_line_id: string
  plan_version: string
  plan_status: string
  build_date: string
  so_id: string
  fg_code: string
  planned_qty: number
}

export type ProductionActual = {
  build_date: string
  so_id: string
  fg_code: string
  built_qty: number
}

export type Product = {
  product_code: string
  name: string
  type: string
  category: string
  uom: string
}

export type BomLine = {
  fg_code: string
  rm_code: string
  qty_per_fg: number
  bom_version: string
  bom_status: string
}

export type PurchaseOrder = {
  po_id: string
  vendor_id: string
  buyer_id: string
  so_id: string
  created_at: string
  approved_at: string | null
  currency: string
  status: string
}

export type PurchaseOrderLine = {
  po_line_id: string
  po_id: string
  rm_code: string
  qty: number
  unit_price: number
  promised_date: string
  qty_received: number
}

export type Receipt = {
  receipt_id: string
  po_line_id: string
  gate_date: string | null
  grn_date: string | null
  qty: number
}

export type QualityCheck = {
  receipt_id: string
  checked_at: string
  qty_passed: number
  qty_rejected: number
  checked_by: string
}

export type InventorySnapshot = {
  snapshot_date: string
  rm_code: string
  so_id: string | null
  qty_usable: number
}

export type Customer = { customer_id: string; name: string; segment: string }
export type Vendor = { vendor_id: string; name: string; country: string; lane: string }
export type Person = { person_id: string; name: string; department: string; role: string }

export type ValueChainRow = {
  customer: string
  so_id: string
  so_due_date: string
  so_value: number
  fg_code: string
  fg_name: string
  build_date: string
  planned_qty: number
  value_at_risk: number
  rm_code: string
  rm_name: string
  qty_needed: number
  qty_usable: number
  stage: string
  owner: string
  days_in_stage: number
  root_cause: string
  severity: string
  vendor: string
  po_id: string
}
