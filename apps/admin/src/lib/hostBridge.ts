/**
 * Typed `postMessage` protocol between the chat host and the admin screens embedded in its Admin tab.
 * Both sides are the same app on the same origin; anything else is dropped silently.
 */

/** Host → embedded admin. `keys` are TanStack Query key prefixes to refetch. */
export type HostMessage =
  | { type: "navigate"; path: string }
  | { type: "dataChanged"; keys: unknown[][] }

/** Embedded admin → host. `path` never carries the `embedded` flag. */
export type AdminMessage = { type: "ready" } | { type: "routeChanged"; path: string }

export type BridgeMessage = HostMessage | AdminMessage

export const EMBEDDED_PARAM = "embedded"

const isPath = (value: unknown): value is string =>
  typeof value === "string" && value.startsWith("/") && !value.startsWith("//")

const validators: Record<BridgeMessage["type"], (data: Record<string, unknown>) => boolean> = {
  navigate: (data) => isPath(data.path),
  dataChanged: (data) => Array.isArray(data.keys) && data.keys.every(Array.isArray),
  ready: () => true,
  routeChanged: (data) => isPath(data.path),
}

/** Pure parser: the message when `data` is a well-formed message of one of `accepted`, else `null`. */
export function parseMessage<T extends BridgeMessage>(
  data: unknown,
  accepted: readonly T["type"][],
): T | null {
  if (typeof data !== "object" || data === null) return null
  const record = data as Record<string, unknown>
  const type = record.type as T["type"]
  if (!accepted.includes(type)) return null
  return validators[type](record) ? (record as T) : null
}

/**
 * Listens on `self` for messages from `source()` (the iframe's window on the host, `window.parent` in
 * the admin) on the same origin. Returns the unsubscribe function.
 */
export function listenBridge<T extends BridgeMessage>(
  self: Window,
  source: () => MessageEventSource | null | undefined,
  accepted: readonly T["type"][],
  onMessage: (message: T) => void,
) {
  function handle(event: MessageEvent) {
    if (event.origin !== self.location.origin) return
    const expected = source()
    if (!expected || event.source !== expected) return
    const message = parseMessage<T>(event.data, accepted)
    if (message) onMessage(message)
  }
  self.addEventListener("message", handle)
  return () => self.removeEventListener("message", handle)
}

/** Posts to `target` restricted to our own origin (never `*`). */
export function sendBridge(target: Window | null | undefined, message: BridgeMessage) {
  target?.postMessage(message, globalThis.location.origin)
}

/** `path` with `embedded=1` added; keeps the rest of the search and hash. */
export function withEmbedded(path: string): string {
  const url = new URL(path, "http://admin.local")
  url.searchParams.set(EMBEDDED_PARAM, "1")
  return url.pathname + url.search + url.hash
}

/** `path` with the `embedded` flag removed (what the host shows in its address bar). */
export function withoutEmbedded(path: string): string {
  const url = new URL(path, "http://admin.local")
  url.searchParams.delete(EMBEDDED_PARAM)
  return url.pathname + url.search + url.hash
}
