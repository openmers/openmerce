import { useStore } from "@nanostores/react"
import { cn } from "@openmers/ui"
import { Outlet, useSearch } from "@tanstack/react-router"
import { $channel } from "../../lib/channel"
import { SettingsNav, Sidebar, useInSettings } from "./Sidebar"
import { useHostBridge } from "./useHostBridge"

export function AppShell() {
  // Keyed by channel so page-local state (e.g. pagination cursors) starts fresh on a channel switch.
  const channel = useStore($channel)
  // Screens only render inside the host Admin tab, which shows store, channel and user menu.
  const embedded = useSearch({ from: "/_app" }).embedded === 1
  useHostBridge(embedded)
  const inSettings = useInSettings()
  return (
    <div className="flex h-screen overflow-hidden bg-nav">
      <Sidebar />
      {inSettings ? <SettingsNav /> : null}
      <div className="my-1 mr-1 flex min-w-0 flex-1 overflow-hidden rounded-2xl bg-card">
        <main key={channel} className="min-w-0 flex-1 overflow-y-auto p-6">
          <div className={cn("flex flex-col gap-4", inSettings && "mx-auto max-w-3xl")}>
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
