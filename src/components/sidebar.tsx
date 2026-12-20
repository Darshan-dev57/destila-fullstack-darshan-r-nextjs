"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard,
  History,
  Inbox,
  CircleHelp,
} from "lucide-react"
import { cn } from "@/lib/utils"

const nav = [
  { href: "/", label: "Plan readiness", icon: LayoutDashboard },
  { href: "/backtest", label: "Back-test", icon: History },
  { href: "/inbox", label: "Value chain inbox", icon: Inbox },
]

export function Sidebar() {
  const pathname = usePathname()

  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[232px] flex-col border-r border-border/70 bg-background lg:flex">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-[13px] font-bold text-primary-foreground">
          D
        </div>
        <div className="leading-tight">
          <div className="text-[15px] font-bold tracking-tight">Destila</div>
          <div className="text-[11px] font-medium text-muted-foreground">
            Plan readiness
          </div>
        </div>
      </div>

      <nav className="mt-2 flex flex-1 flex-col gap-0.5 px-3">
        {nav.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href)
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "group flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150",
                active
                  ? "bg-secondary text-foreground"
                  : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
              )}
            >
              <Icon
                className={cn(
                  "h-[17px] w-[17px] transition-colors",
                  active ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
                )}
                strokeWidth={1.8}
              />
              {item.label}
            </Link>
          )
        })}
      </nav>

      <div className="border-t border-border/70 p-4">
        <div className="rounded-lg bg-secondary/60 p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <CircleHelp className="h-3.5 w-3.5" strokeWidth={1.8} />
            How the score works
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            A build is only as ready as its least-ready part. We score every
            part, then weight by order value.
          </p>
        </div>
        <p className="mt-3 px-1 text-[11px] text-muted-foreground/70">
          Data as of 15 Dec 2026
        </p>
      </div>
    </aside>
  )
}
