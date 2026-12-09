import { describe, expect, it } from "vitest"
import { appManifestSchema } from "./manifest"

const base = {
  id: "acme-loyalty",
  name: "Loyalty",
  version: "1.0.0",
  registerUrl: "https://acme.example/register",
}
const tool = (name: string) => ({
  name,
  description: "Does a thing",
  inputSchema: { type: "object", additionalProperties: false, properties: {} },
  url: "https://acme.example/tool",
})

describe("appManifestSchema", () => {
  it("accepts a minimal manifest and applies defaults", () => {
    const parsed = appManifestSchema.parse(base)
    expect(parsed.permissions).toEqual([])
    expect(parsed.agentTools).toEqual([])
  })

  it("defaults tool risk to external and rejects bad tool names", () => {
    expect(
      appManifestSchema.parse({ ...base, agentTools: [tool("sync_points")] }).agentTools[0]?.risk,
    ).toBe("external")
    expect(appManifestSchema.safeParse({ ...base, agentTools: [tool("Bad-Name")] }).success).toBe(
      false,
    )
  })

  it("rejects duplicate tools, more than 20 tools and open tool input schemas", () => {
    expect(
      appManifestSchema.safeParse({ ...base, agentTools: [tool("a"), tool("a")] }).success,
    ).toBe(false)
    const many = Array.from({ length: 21 }, (_, i) => tool(`t${i}`))
    expect(appManifestSchema.safeParse({ ...base, agentTools: many }).success).toBe(false)
    const open = { ...tool("a"), inputSchema: { type: "object" } }
    expect(appManifestSchema.safeParse({ ...base, agentTools: [open] }).success).toBe(false)
  })

  it("requires https URLs and rejects unknown keys", () => {
    expect(appManifestSchema.safeParse({ ...base, registerUrl: "http://x.example" }).success).toBe(
      false,
    )
    expect(appManifestSchema.safeParse({ ...base, extra: 1 }).success).toBe(false)
  })
})
