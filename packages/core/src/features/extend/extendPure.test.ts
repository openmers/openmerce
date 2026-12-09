import { describe, expect, it } from "vitest"
import { z } from "zod"
import { crudPermissions } from "./crudPermissions"
import { diffPermissions } from "./diffPermissions"
import { DuplicateCustomField, mergeDefinitions } from "./mergeDefinitions"
import { resolveMessage } from "./resolveMessage"
import { runGuards } from "./runGuards"
import { appToolName, duplicateToolNames } from "./toolName"
import { validateMetadataWrite } from "./validateMetadataWrite"

describe("mergeDefinitions", () => {
  it("merges and rejects a duplicate field", () => {
    const a = { source: "config", definitions: { x: z.string() } }
    const b = { source: "acme", definitions: { y: z.string() } }
    expect(Object.keys(mergeDefinitions([a, b]))).toEqual(["x", "y"])
    expect(() => mergeDefinitions([a, { source: "acme", definitions: { x: z.string() } }])).toThrow(
      DuplicateCustomField,
    )
  })
})

describe("validateMetadataWrite", () => {
  it("allows own prefix, rejects foreign keys and oversize", () => {
    expect(validateMetadataWrite("acme", {}, { "acme.points": 1 })).toEqual({ ok: true })
    expect(validateMetadataWrite("acme", {}, { "other.points": 1 }).ok).toBe(false)
    expect(validateMetadataWrite("acme", {}, { "acme.": 1 }).ok).toBe(false)
    expect(validateMetadataWrite("acme", {}, { "acme.big": "x".repeat(2100) }).ok).toBe(false)
    const current = Object.fromEntries(
      Array.from({ length: 9 }, (_, i) => [`acme.k${i}`, "x".repeat(1900)]),
    )
    expect(validateMetadataWrite("acme", current, { "acme.more": "y" }).ok).toBe(false)
  })
})

describe("diffPermissions", () => {
  it("asks again only when scopes are added", () => {
    expect(diffPermissions(["a"], ["a", "b"])).toEqual({
      added: ["b"],
      removed: [],
      needsReapproval: true,
    })
    expect(diffPermissions(["a", "b"], ["a"]).needsReapproval).toBe(false)
    expect(diffPermissions(["a"], ["a"]).needsReapproval).toBe(false)
  })
})

describe("tool names", () => {
  it("builds names and finds duplicates", () => {
    expect(appToolName("acme", "sync")).toBe("app_acme_sync")
    expect(() => appToolName("Acme", "sync")).toThrow()
    expect(duplicateToolNames(["a", "b", "a"])).toEqual(["a"])
  })
})

describe("crudPermissions", () => {
  it("builds the three keys", () => {
    expect(crudPermissions("reviews")).toEqual(["reviews:read", "reviews:write", "reviews:delete"])
    expect(() => crudPermissions("Bad Name")).toThrow()
  })
})

describe("resolveMessage", () => {
  const messages = { en: { hi: "Hello" }, tr: { hi: "Merhaba" } }
  it("falls back through language, channel default and en", () => {
    expect(resolveMessage(messages, "hi", "tr-TR,en;q=0.5", "en")).toBe("Merhaba")
    expect(resolveMessage(messages, "hi", "de", "tr")).toBe("Merhaba")
    expect(resolveMessage(messages, "hi", null, "de")).toBe("Hello")
    expect(() => resolveMessage(messages, "nope", null, "en")).toThrow()
  })
})

describe("runGuards", () => {
  it("first rejection wins and stops", async () => {
    let called = 0
    const result = await runGuards<number>(
      [
        () => ({ allow: true }),
        () => ({ allow: false, reason: "no" }),
        () => {
          called += 1
          return { allow: true }
        },
      ],
      1,
    )
    expect(result).toEqual({ allow: false, reason: "no" })
    expect(called).toBe(0)
    expect(await runGuards([], 1)).toEqual({ allow: true })
  })
})
