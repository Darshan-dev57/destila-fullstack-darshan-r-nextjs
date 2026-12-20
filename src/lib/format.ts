/** Indian-number formatting helpers used across the UI. */

export function formatInr(value: number, opts?: { compact?: boolean }): string {
  const v = Math.round(value)
  if (opts?.compact !== false) {
    if (Math.abs(v) >= 1_00_00_000) return `₹${(v / 1_00_00_000).toFixed(2)} Cr`
    if (Math.abs(v) >= 1_00_000) return `₹${(v / 1_00_000).toFixed(1)} L`
    if (Math.abs(v) >= 1_000) return `₹${(v / 1_000).toFixed(1)}k`
  }
  return `₹${v.toLocaleString("en-IN")}`
}

export function formatPct(value: number, digits = 0): string {
  return `${(value * 100).toFixed(digits)}%`
}

export function formatDate(iso: string): string {
  const d = new Date(iso + "T00:00:00")
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
}

export function formatDateLong(iso: string): string {
  const d = new Date(iso + "T00:00:00")
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  })
}

export function formatMonth(month: string): string {
  const [y, m] = month.split("-").map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  })
}

export function formatMonthShort(month: string): string {
  const [y, m] = month.split("-").map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "short" })
}

export function formatQty(n: number): string {
  return n.toLocaleString("en-IN")
}

export function scoreTone(score: number): "ok" | "warn" | "bad" {
  if (score >= 0.9) return "ok"
  if (score >= 0.6) return "warn"
  return "bad"
}
