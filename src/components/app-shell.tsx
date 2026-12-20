import { Sidebar } from "@/components/sidebar"
import { MobileNav } from "@/components/mobile-nav"

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <Sidebar />
      <main className="lg:pl-[232px]">
        <div className="mx-auto w-full max-w-[1240px] px-5 pb-24 pt-6 sm:px-8 lg:px-10 lg:pb-16">
          {children}
        </div>
      </main>
      <MobileNav />
    </div>
  )
}
