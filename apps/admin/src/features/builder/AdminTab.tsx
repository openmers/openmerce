import { useStore } from "@nanostores/react"
import { useCallback, useEffect, useRef, useState } from "react"
import { adminHref } from "../../lib/basePath"
import { $channel } from "../../lib/channel"
import { type AdminMessage, listenBridge, sendBridge, withEmbedded } from "../../lib/hostBridge"
import { $agentChanges } from "./agentChanges"
import { FrameToolbar } from "./FrameToolbar"

const ADMIN_TYPES = ["ready", "routeChanged"] as const

/** The admin's own screens in embedded mode; the address bar follows the iframe's route. */
export function AdminTab({ initialPath }: { initialPath: string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const ready = useRef(false)
  const current = useRef(initialPath)
  const [path, setPath] = useState(initialPath)
  // `src` only changes on an explicit (re)load; in-frame navigation never touches it.
  const [load, setLoad] = useState({ src: initialPath, key: 0 })
  const channel = useStore($channel)
  const loadedChannel = useRef(channel)
  const agentChanges = useStore($agentChanges)
  const seenChanges = useRef(agentChanges)

  const track = useCallback((next: string) => {
    current.current = next
    setPath(next)
  }, [])

  const reload = useCallback(() => {
    ready.current = false
    setLoad((previous) => ({ src: current.current, key: previous.key + 1 }))
  }, [])

  useEffect(
    () =>
      listenBridge<AdminMessage>(
        window,
        () => frame.current?.contentWindow,
        ADMIN_TYPES,
        (message) => {
          if (message.type === "ready") ready.current = true
          else track(message.path)
        },
      ),
    [track],
  )

  // The embedded admin reads the channel once at start-up; a host channel switch reloads it in place.
  useEffect(() => {
    if (loadedChannel.current === channel) return
    loadedChannel.current = channel
    reload()
  }, [channel, reload])

  // Agent writes land outside this frame; refetch its data in place so unsaved form input survives.
  useEffect(() => {
    if (seenChanges.current === agentChanges) return
    seenChanges.current = agentChanges
    if (ready.current) sendBridge(frame.current?.contentWindow, { type: "dataChanged", keys: [[]] })
  }, [agentChanges])

  function go(next: string) {
    track(next)
    if (ready.current) sendBridge(frame.current?.contentWindow, { type: "navigate", path: next })
    else reload()
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FrameToolbar
        label="Admin address"
        path={path}
        onGo={go}
        onReload={reload}
        onBack={() => frame.current?.contentWindow?.history.back()}
        openHref={adminHref(path)}
      />
      <iframe
        key={load.key}
        ref={frame}
        title="Admin screen"
        src={withEmbedded(adminHref(load.src))}
        className="w-full flex-1 border-0"
      />
    </div>
  )
}
