import { useQueryClient } from "@tanstack/react-query"
import { useLocation, useRouter } from "@tanstack/react-router"
import { useEffect } from "react"
import { stripAdminBase } from "../../lib/basePath"
import {
  type HostMessage,
  listenBridge,
  sendBridge,
  withEmbedded,
  withoutEmbedded,
} from "../../lib/hostBridge"

const HOST_TYPES = ["navigate", "dataChanged"] as const

/** Embedded side of the bridge: reports readiness and route changes, obeys the host's commands. */
export function useHostBridge(enabled: boolean) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const href = useLocation({ select: (location) => location.href })

  useEffect(() => {
    if (!enabled || window.parent === window) return
    const off = listenBridge<HostMessage>(
      window,
      () => window.parent,
      HOST_TYPES,
      (message) => {
        if (message.type === "navigate") void router.navigate({ href: withEmbedded(message.path) })
        else for (const queryKey of message.keys) void queryClient.invalidateQueries({ queryKey })
      },
    )
    sendBridge(window.parent, { type: "ready" })
    return off
  }, [enabled, router, queryClient])

  useEffect(() => {
    if (enabled && window.parent !== window) {
      sendBridge(window.parent, {
        type: "routeChanged",
        path: stripAdminBase(withoutEmbedded(href)),
      })
    }
  }, [enabled, href])
}
