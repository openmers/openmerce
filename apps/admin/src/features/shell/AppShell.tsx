import { useStore } from "@nanostores/react"
import { Outlet, useSearch } from "@tanstack/react-router"
import { $channel } from "../../lib/channel"
import { Sidebar } from "./Sidebar"
import { TopBar } from "./TopBar"
import { useHostBridge } from "./useHostBridge"

export function AppShell() {
  // Keyed by channel so page-local state (e.g. pagination cursors) starts fresh on a channel switch.
  const channel = useStore($channel)
  // In the host's Admin tab the host already shows store, channel and user menu; keep only our nav.
  const embedded = useSearch({ from: "/_app" }).embedded === 1
  useHostBridge(embedded)
  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        {!embedded && <TopBar />}
        <main key={channel} className="flex flex-1 flex-col gap-4 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
