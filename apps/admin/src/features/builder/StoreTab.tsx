import { Button, cn } from "@openmers/ui"
import { useState } from "react"
import { FrameToolbar } from "./FrameToolbar"

/** Storefront preview origin; the dev storefront's default port when unset. */
export const STOREFRONT_URL = import.meta.env.VITE_STOREFRONT_URL || "http://localhost:4321"

type Device = "desktop" | "mobile"

/**
 * Storefront preview. The storefront is another origin, so the route bar drives the frame and cannot
 * follow in-frame clicks. Draft token and element selection come with the theme and agent work.
 */
export function StoreTab() {
  const [load, setLoad] = useState({ path: "/", key: 0 })
  const [device, setDevice] = useState<Device>("desktop")
  const url = new URL(load.path, STOREFRONT_URL).href

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FrameToolbar
        label="Store address"
        path={load.path}
        onGo={(path) => setLoad((previous) => ({ path, key: previous.key + 1 }))}
        onReload={() => setLoad((previous) => ({ ...previous, key: previous.key + 1 }))}
        openHref={url}
      >
        {(["desktop", "mobile"] as const).map((item) => (
          <Button
            key={item}
            type="button"
            size="small"
            variant={device === item ? "secondary" : "transparent"}
            aria-pressed={device === item}
            onClick={() => setDevice(item)}
          >
            {item === "desktop" ? "Desktop" : "Mobile"}
          </Button>
        ))}
        <Button type="button" size="small" variant="transparent" disabled>
          Select element
        </Button>
      </FrameToolbar>
      <div className="flex min-h-0 flex-1 justify-center bg-muted">
        <iframe
          key={load.key}
          title="Store preview"
          src={url}
          className={cn("h-full border-0 bg-background", device === "mobile" ? "w-97.5" : "w-full")}
        />
      </div>
    </div>
  )
}
