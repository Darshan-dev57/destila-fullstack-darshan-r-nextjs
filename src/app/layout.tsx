import type { Metadata } from "next"
import "@/styles/globals.css"
import { AppShell } from "@/components/app-shell"

export const metadata: Metadata = {
  title: "Plan Readiness — Destila",
  description:
    "How much of the factory plan can actually be built on time, and what to chase first.",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className="font-sans antialiased bg-background text-foreground">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  )
}
