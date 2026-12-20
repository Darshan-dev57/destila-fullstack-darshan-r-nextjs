import { NextRequest } from "next/server"
import { loadDataset } from "@/lib/data"
import { scoreMonth, DEFAULT_PARAMS } from "@/lib/score"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
  const ds = loadDataset()
  const { searchParams } = req.nextUrl
  const month = searchParams.get("month") ?? "2026-12"
  const asOf = searchParams.get("asOf") ?? "2026-12-15"

  const result = scoreMonth(ds, { month, asOf })

  return Response.json({
    ...result,
    params: DEFAULT_PARAMS,
  })
}
