import { expect, it } from "vitest"
import { issueKey, verifyKey } from "./machineKey"

it("issues a key and verifies only that key", async () => {
  const { key, digest } = await issueKey("omk_live", (n) => new Uint8Array(n).fill(1))
  expect(key).toBe(`omk_live_${"01".repeat(32)}`)
  expect(digest).not.toContain(key)
  expect(await verifyKey(key, digest)).toBe(true)
  expect(await verifyKey(`${key}0`, digest)).toBe(false)
  expect(await verifyKey("other_key", digest)).toBe(false)
})
