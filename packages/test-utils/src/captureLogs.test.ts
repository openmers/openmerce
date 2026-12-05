import { afterEach, describe, expect, it } from "vitest"
import { type CapturedLogs, captureLogs } from "./captureLogs"

let active: CapturedLogs | undefined

function capture(): CapturedLogs {
  active = captureLogs()
  return active
}

afterEach(() => {
  active?.restore()
  active = undefined
})

describe("captureLogs", () => {
  it("captures every console level and formats non-string arguments", () => {
    const logs = capture()
    console.log("first", 2)
    console.info("info")
    console.warn({ code: "W" })
    console.error(new Error("boom"))
    console.debug("debug")

    const lines = logs.lines()
    expect(lines).toHaveLength(5)
    expect(lines[0]).toBe("first 2")
    expect(lines[1]).toBe("info")
    expect(lines[2]).toBe('{"code":"W"}')
    expect(lines[3]).toContain("Error: boom")
    expect(lines[4]).toBe("debug")
  })

  it("returns a copy from lines()", () => {
    const logs = capture()
    console.log("one")
    logs.lines().push("not captured")
    expect(logs.lines()).toEqual(["one"])
  })

  it("restores the original console methods and tolerates a second restore", () => {
    const original = console.log
    const logs = capture()
    expect(console.log).not.toBe(original)
    logs.restore()
    expect(console.log).toBe(original)
    logs.restore()
  })

  it("passes when no captured line contains personal data", () => {
    const logs = capture()
    console.log("order ord_123 placed for customer cus_456")
    console.warn("payment status: paid")
    expect(() => logs.expectNoPersonalData()).not.toThrow()
  })

  it("fails on an email address", () => {
    const logs = capture()
    console.log("customer jane.doe@example.com signed in")
    expect(() => logs.expectNoPersonalData()).toThrow(/personal data/)
  })

  it("fails on a long phone number", () => {
    const logs = capture()
    console.error("sms to +905551234567 failed")
    expect(() => logs.expectNoPersonalData()).toThrow(/personal data/)
  })
})
