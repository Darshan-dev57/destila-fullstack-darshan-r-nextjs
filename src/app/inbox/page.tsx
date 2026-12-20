import { loadDataset } from "@/lib/data"
import { InboxExplorer } from "@/components/inbox-explorer"

export const dynamic = "force-dynamic"

export default async function InboxPage() {
  const ds = loadDataset()

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-bold tracking-tight">Value chain inbox</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Every open problem between a customer order and the stores — one row
          per part per product per order. Filter, search and drill into the
          customer or the owner who has to act.
        </p>
      </header>

      <InboxExplorer rows={ds.valueChain} />
    </div>
  )
}
