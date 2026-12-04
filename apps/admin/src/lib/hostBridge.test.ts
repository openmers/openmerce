import { afterEach, describe, expect, it, vi } from "vitest"
import {
  type AdminMessage,
  type HostMessage,
  listenBridge,
  parseMessage,
  sendBridge,
  withEmbedded,
  withoutEmbedded,
} from "./hostBridge"

const HOST_TYPES = ["navigate", "dataChanged"] as const
const cleanups: (() => void)[] = []
afterEach(() => {
  for (const off of cleanups.splice(0)) off()
})

function deliver(data: unknown, origin = window.location.origin, source: Window = window) {
  window.dispatchEvent(new MessageEvent("message", { data, origin, source }))
}

function listenAsAdmin() {
  const received: HostMessage[] = []
  cleanups.push(
    listenBridge<HostMessage>(
      window,
      () => window,
      HOST_TYPES,
      (m) => received.push(m),
    ),
  )
  return received
}

describe("hostBridge", () => {
  it("drops messages from another origin", () => {
    const received = listenAsAdmin()
    deliver({ type: "navigate", path: "/orders" }, "https://evil.example")
    expect(received).toEqual([])
  })

  it("drops messages from an unexpected source window", () => {
    const received: HostMessage[] = []
    cleanups.push(
      listenBridge<HostMessage>(
        window,
        () => null,
        HOST_TYPES,
        (m) => received.push(m),
      ),
    )
    deliver({ type: "navigate", path: "/orders" })
    expect(received).toEqual([])
  })

  it("ignores unknown types, types meant for the other side and malformed payloads", () => {
    const received = listenAsAdmin()
    deliver({ type: "selfDestruct" })
    deliver({ type: "routeChanged", path: "/orders" })
    deliver({ type: "navigate", path: "//evil.example/x" })
    deliver({ type: "dataChanged", keys: "products" })
    deliver("navigate")
    expect(received).toEqual([])
    expect(parseMessage<AdminMessage>({ type: "ready" }, ["ready"])).toEqual({ type: "ready" })
  })

  it("round-trips navigate from sender to listener on the same origin", () => {
    const received = listenAsAdmin()
    const target = { postMessage: vi.fn() } as unknown as Window
    sendBridge(target, { type: "navigate", path: "/products?q=a" })

    const [data, targetOrigin] = vi.mocked(target.postMessage).mock.calls[0] ?? []
    expect(targetOrigin).toBe(window.location.origin)
    deliver(data)
    expect(received).toEqual([{ type: "navigate", path: "/products?q=a" }])
  })

  it("adds and removes the embedded flag without touching the rest of the path", () => {
    expect(withEmbedded("/products?q=a#top")).toBe("/products?q=a&embedded=1#top")
    expect(withoutEmbedded("/products?embedded=1&q=a")).toBe("/products?q=a")
  })
})
