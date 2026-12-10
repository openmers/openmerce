import { captureLogs, describeOnTargets } from "@openmers/test-utils"
import { afterEach, describe, expect, it, vi } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { setSetting } from "../settings"
import {
  DEAD_MAN_PING_URL_KEY,
  DEAD_MAN_SWITCH_TASK,
  deadManHeartbeatKey,
  runDeadManSwitch,
} from "./deadManSwitch"

const NOW = 1_700_000_000_000
const PING_URL = "https://monitor.example.test/ping"

describeOnTargets("runDeadManSwitch", (getDb) => {
  const platform = () => sqlitePlatform(getDb())

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("records the heartbeat and pings the configured URL", async () => {
    const p = platform()
    await setSetting(
      p,
      { scope: "global", scopeId: 0, key: DEAD_MAN_PING_URL_KEY, value: PING_URL },
      NOW,
      { type: "system" },
    )
    const fetchMock = vi.fn(async () => new Response("ok"))
    vi.stubGlobal("fetch", fetchMock)

    const result = await runDeadManSwitch(p, { now: NOW })

    expect(result).toEqual({ heartbeatAt: NOW, pinged: true })
    expect(await p.cache.get(deadManHeartbeatKey())).toBe(NOW)
    expect(fetchMock).toHaveBeenCalledWith(PING_URL, { method: "GET" })
  })

  it("does nothing beyond the heartbeat when no URL is configured", async () => {
    const p = platform()
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)

    const result = await runDeadManSwitch(p, { now: NOW })

    expect(result).toEqual({ heartbeatAt: NOW, pinged: false })
    expect(await p.cache.get(deadManHeartbeatKey())).toBe(NOW)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("prefers the channel URL over the global one", async () => {
    const p = platform()
    await setSetting(
      p,
      { scope: "global", scopeId: 0, key: DEAD_MAN_PING_URL_KEY, value: PING_URL },
      NOW,
      { type: "system" },
    )
    const channelUrl = "https://monitor.example.test/channel"
    await setSetting(
      p,
      { scope: "channel", scopeId: 7, key: DEAD_MAN_PING_URL_KEY, value: channelUrl },
      NOW,
      { type: "system" },
    )
    const fetchMock = vi.fn(async () => new Response("ok"))
    vi.stubGlobal("fetch", fetchMock)

    const result = await runDeadManSwitch(p, { now: NOW, channelId: 7 })

    expect(result.pinged).toBe(true)
    expect(await p.cache.get(deadManHeartbeatKey(7))).toBe(NOW)
    expect(fetchMock).toHaveBeenCalledWith(channelUrl, { method: "GET" })
  })

  it("swallows a failed ping, logs it and keeps the heartbeat", async () => {
    const p = platform()
    await setSetting(
      p,
      { scope: "global", scopeId: 0, key: DEAD_MAN_PING_URL_KEY, value: PING_URL },
      NOW,
      { type: "system" },
    )
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("connection refused")
      }),
    )
    const logs = captureLogs()
    try {
      const result = await runDeadManSwitch(p, { now: NOW })

      expect(result).toMatchObject({ heartbeatAt: NOW, pinged: false, error: "connection refused" })
      expect(await p.cache.get(deadManHeartbeatKey())).toBe(NOW)
      expect(logs.lines().some((line) => line.includes("dead-man switch ping failed"))).toBe(true)
      expect(logs.lines().some((line) => line.includes(DEAD_MAN_SWITCH_TASK))).toBe(true)
    } finally {
      logs.restore()
    }
  })

  it("swallows a timed-out ping and keeps the heartbeat", async () => {
    const p = platform()
    await setSetting(
      p,
      { scope: "global", scopeId: 0, key: DEAD_MAN_PING_URL_KEY, value: PING_URL },
      NOW,
      { type: "system" },
    )
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    )
    const logs = captureLogs()
    try {
      const result = await runDeadManSwitch(p, {
        now: NOW,
        timeoutMs: 10,
        setTimer: (fn) => {
          fn()
          return () => {}
        },
      })

      expect(result).toMatchObject({ heartbeatAt: NOW, pinged: false })
      expect(result.error).toMatch(/timed out/)
      expect(await p.cache.get(deadManHeartbeatKey())).toBe(NOW)
      expect(logs.lines().some((line) => line.includes("dead-man switch ping failed"))).toBe(true)
    } finally {
      logs.restore()
    }
  })
})

describe("deadManHeartbeatKey", () => {
  it("separates the global key from channel keys", () => {
    expect(deadManHeartbeatKey()).toBe("observability:dead_man_switch:heartbeat")
    expect(deadManHeartbeatKey(3)).toBe("observability:dead_man_switch:heartbeat:3")
  })
})
