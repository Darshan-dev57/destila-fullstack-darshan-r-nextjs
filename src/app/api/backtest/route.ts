import { NextRequest } from "next/server"
import { loadDataset } from "@/lib/data"
import { backtest } from "@/lib/score"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
  const ds = loadDataset()
  const { searchParams } = req.nextUrl
  const month = searchParams.get("month") ?? "2026-11"
  const asOf = searchParams.get("asOf") ?? "2026-11-01"

  const result = backtest(ds, asOf, month)
  return Response.json(result)
}
