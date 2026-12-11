import type { CompatibilityInput } from "@openmers/core"
import { describe, expect, it, vi } from "vitest"
import { main, parseUpgradeCheckArgs, runUpgradeCheck } from "./upgradeCheck"

const compatible: CompatibilityInput = {
  coreVersion: "1.4.2",
  nodeVersion: "22.1.0",
  nodeRange: ">=22",
  apps: [],
}

describe("parseUpgradeCheckArgs", () => {
  it("accepts --check and a bare invocation", () => {
    expect(parseUpgradeCheckArgs(["--check"])).toEqual({ check: true })
    expect(parseUpgradeCheckArgs([])).toEqual({ check: true })
  })

  it("rejects any other argument", () => {
    expect(() => parseUpgradeCheckArgs(["--apply"])).toThrow("unknown argument: --apply")
  })
})

describe("runUpgradeCheck", () => {
  it("returns 0 and logs the versions when compatible", () => {
    const log = vi.fn()
    const error = vi.fn()
    expect(runUpgradeCheck(compatible, log, error)).toBe(0)
    expect(log).toHaveBeenCalledWith("compatibility ok: core 1.4.2, node 22.1.0")
    expect(error).not.toHaveBeenCalled()
  })

  it("returns 1 and reports every incompatibility", () => {
    const error = vi.fn()
    const code = runUpgradeCheck(
      {
        ...compatible,
        nodeVersion: "18.0.0",
        apps: [{ name: "reviews", compatibility: "banana" }],
      },
      vi.fn(),
      error,
    )
    expect(code).toBe(1)
    expect(error).toHaveBeenCalledTimes(2)
    expect(error).toHaveBeenCalledWith(expect.stringContaining("node 18.0.0"))
    expect(error).toHaveBeenCalledWith(expect.stringContaining("app reviews"))
  })
})

describe("main", () => {
  it("exits 2 on an unknown flag", async () => {
    const error = vi.fn()
    expect(await main(["--bogus"], vi.fn(), error, compatible)).toBe(2)
    expect(error).toHaveBeenCalledWith("unknown argument: --bogus")
  })

  it("exits 1 on an incompatible setup", async () => {
    expect(await main(["--check"], vi.fn(), vi.fn(), { ...compatible, coreVersion: "x" })).toBe(1)
  })
})
