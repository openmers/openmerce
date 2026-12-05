import { afterEach, describe, expect, it, vi } from "vitest"
import { purgeStock } from "./purgeStock"

afterEach(() => {
  vi.restoreAllMocks()
})

describe("purgeStock", () => {
  it("purges only the product tag and reports success", async () => {
    const calls: string[][] = []
    const purge = async (tags: readonly string[]) => {
      calls.push([...tags])
    }
    expect(await purgeStock(purge, "prd_01")).toBe(true)
    expect(calls).toEqual([["product:prd_01"]])
  })

  it("swallows the failure, logs it through the injected logger and never purges everything", async () => {
    const calls: string[][] = []
    const failures: string[] = []
    const purge = async (tags: readonly string[]) => {
      calls.push([...tags])
      throw new Error("cache api unavailable")
    }
    const ok = await purgeStock(purge, "prd_01", {
      onFailure: ({ tag, error }) => failures.push(`${tag}: ${(error as Error).message}`),
    })
    expect(ok).toBe(false)
    expect(calls).toEqual([["product:prd_01"]])
    expect(failures).toEqual(["product:prd_01: cache api unavailable"])
  })

  it("logs to console.warn by default", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    const purge = async () => {
      throw new Error("down")
    }
    expect(await purgeStock(purge, "prd_02")).toBe(false)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).toContain("product:prd_02")
  })
})
