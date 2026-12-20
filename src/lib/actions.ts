import type { Blocker } from "./score"

export type ChaseAction = {
  rank: number
  action: string
  part: string
  partCode: string
  stage: string
  owner: string
  vendor: string | null
  po: string | null
  gainInr: number
  gainPts: number
  buildsAffected: number
  rmCode: string
}

/** Turn the score's blockers into plain-language actions with an owner. */
export function buildChaseList(
  blockers: Blocker[],
  valueTotal: number
): ChaseAction[] {
  return blockers.map((b, i) => {
    let action: string
    switch (b.stage) {
      case "BOM not approved":
        action = `Get the BOM approved for ${b.rm_name}`
        break
      case "PO not raised":
        action = b.vendor_name
          ? `Raise a PO for ${b.rm_name} with ${b.vendor_name}`
          : `Raise a PO for ${b.rm_name}`
        break
      case "PO awaiting approval":
        action = `Approve ${b.po_id ?? "the PO"} for ${b.rm_name}`
        break
      case "PO late":
        action = b.vendor_name
          ? `Chase ${b.vendor_name} for ${b.rm_name}`
          : `Chase supplier for ${b.rm_name}`
        break
      case "PO on the way":
        action = b.vendor_name
          ? `Confirm the delivery of ${b.rm_name} from ${b.vendor_name}`
          : `Confirm the delivery date for ${b.rm_name}`
        break
      case "In quality check":
        action = `Clear the quality check for ${b.rm_name}`
        break
      default:
        action = b.vendor_name
          ? `Find stock or chase ${b.vendor_name} for ${b.rm_name}`
          : `Find stock for ${b.rm_name}`
    }
    return {
      rank: i + 1,
      action,
      part: b.rm_name,
      partCode: b.rm_code,
      stage: b.stage,
      owner: b.owner,
      vendor: b.vendor_name,
      po: b.po_id,
      gainInr: b.gain_if_fixed,
      gainPts: valueTotal > 0 ? (b.gain_if_fixed / valueTotal) * 100 : 0,
      buildsAffected: b.builds_affected,
      rmCode: b.rm_code,
    }
  })
}
