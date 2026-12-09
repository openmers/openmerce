import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"

/**
 * Core queries whose signature takes an optional `scope`. An admin route that calls one without
 * `adminScope(...)` falls back to `allowAllScope()` and silently reads every row. Keep this list in
 * sync with `packages/core` when a new scoped read is added.
 */
const SCOPED_QUERIES = ["getOrder", "getProduct", "listOrders", "listProducts"] as const

const ADMIN_ROOT = join(process.cwd(), "apps/api/src/admin")

type Violation = { file: string; query: string }

const CALL = new RegExp(`\\b(?:${SCOPED_QUERIES.join("|")})\\s*\\(`, "g")

/** `source.slice(openParen, closeParen + 1)`, skipping parens inside quotes; `null` when unbalanced. */
function argumentList(source: string, openParen: number): string | null {
  let depth = 0
  let quote: string | null = null
  for (let i = openParen; i < source.length; i += 1) {
    const ch = source[i]
    if (quote) {
      if (ch === "\\") i += 1
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch
    } else if (ch === "(") {
      depth += 1
    } else if (ch === ")") {
      depth -= 1
      if (depth === 0) return source.slice(openParen, i + 1)
    }
  }
  return null
}

/** Every scoped-query call in `source` whose arguments already contain `adminScope(`. */
function unscopedCalls(source: string, file: string): Violation[] {
  const violations: Violation[] = []
  for (const match of source.matchAll(CALL)) {
    const name = match[0].slice(0, match[0].indexOf("(")).trim()
    const openParen = (match.index ?? 0) + match[0].length - 1
    const args = argumentList(source, openParen)
    if (!args?.includes("adminScope(")) violations.push({ file, query: name })
  }
  return violations
}

function adminSources(dir = ADMIN_ROOT): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : adminSources(path)
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [path] : []
  })
}

const describeViolation = (v: Violation) =>
  `${v.file} calls ${v.query}(...) without adminScope(...); pass the admin's record scope`

describe("admin read paths must pass adminScope", () => {
  it("scans every admin source file and finds each scoped query approved by adminScope", () => {
    const files = adminSources()
    expect(files.length).toBeGreaterThan(0)
    const violations = files.flatMap((file) =>
      unscopedCalls(readFileSync(file, "utf8"), relative(process.cwd(), file)),
    )
    expect(violations.map(describeViolation)).toEqual([])

    // Guard the scanner itself: the known routes must be seen, including all four queries.
    const calls = files.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(CALL)].map((m) => ({
        file: relative(process.cwd(), file),
        query: m[0].slice(0, m[0].indexOf("(")).trim(),
      })),
    )
    expect(new Set(calls.map((c) => c.query))).toEqual(new Set(SCOPED_QUERIES))
    const filesWithCalls = new Set(calls.map((c) => c.file))
    for (const known of [
      "apps/api/src/admin/orders/index.ts",
      "apps/api/src/admin/products/get.ts",
      "apps/api/src/admin/products/list.ts",
    ]) {
      expect(filesWithCalls.has(known)).toBe(true)
    }
  })

  it("reports a call that omits the scope, naming file and query", () => {
    const source = `listOrders(context.platform, { channelId: context.ctx.channel.id })`
    expect(unscopedCalls(source, "apps/api/src/admin/orders/bad.ts")).toEqual([
      { file: "apps/api/src/admin/orders/bad.ts", query: "listOrders" },
    ])
    expect(describeViolation(unscopedCalls(source, "bad.ts")[0] as Violation)).toContain(
      "bad.ts calls listOrders(...) without adminScope(...)",
    )
  })

  it("still reports when adminScope appears elsewhere in the file", () => {
    const source = [
      `const scope = await adminScope(context, "orders")`,
      `const page = await listOrders(context.platform, { channelId: 1 })`,
    ].join("\n")
    expect(unscopedCalls(source, "bad.ts")).toEqual([{ file: "bad.ts", query: "listOrders" }])
  })

  it("accepts a scope inside the call, including positional arguments and nested calls", () => {
    const source = [
      `const page = await listOrders(context.platform, {`,
      `  channelId: 1,`,
      `  scope: await adminScope(context, "orders"),`,
      `})`,
      `const product = await getProduct(ctx, input.publicId, await adminScope(context, "products"))`,
    ].join("\n")
    expect(unscopedCalls(source, "good.ts")).toEqual([])
  })

  it("fails closed on an unbalanced call rather than assuming a scope", () => {
    expect(unscopedCalls(`getOrder(context.platform, {`, "broken.ts")).toEqual([
      { file: "broken.ts", query: "getOrder" },
    ])
  })
})

/** Routes over channel-linked records that do not address an existing record (lists, plain creates). */
const NO_RECORD = new Set(["index.ts", "list.ts", "create.ts", "createMany.ts"])
const CHANNEL_LINKED = ["facets", "payment-methods", "products", "promotions", "shipping-methods"]

describe("admin routes over channel-linked records must check the record's channels", () => {
  it("every get/update/delete/setChannels/bulk route calls assertRecordAccess or recordDenial", () => {
    const files = CHANNEL_LINKED.flatMap((dir) => adminSources(join(ADMIN_ROOT, dir)))
    const unchecked = files
      .map((file) => relative(ADMIN_ROOT, file))
      .filter((file) => !NO_RECORD.has(file.slice(file.indexOf("/") + 1)))
      .filter((file) => !file.includes("__testing__"))
      .filter(
        (file) =>
          !/\b(assertRecordAccess|recordDenial)\(/.test(
            readFileSync(join(ADMIN_ROOT, file), "utf8"),
          ),
      )
    expect(unchecked).toEqual([])
    expect(files.some((file) => file.endsWith("variants/create.ts"))).toBe(true)
  })
})

describe("admin routes acting on a named channel must check it", () => {
  it("channel and theme routes reach channels only through targetChannelOr404 or themeChannelId", () => {
    const files = ["channels", "themes"].flatMap((dir) => adminSources(join(ADMIN_ROOT, dir)))
    const bare = files
      .map((file) => relative(ADMIN_ROOT, file))
      // `index` holds the snapshot read and the guarded write; `lookup` defines both helpers.
      .filter((file) => !["channels/index.ts", "channels/lookup.ts"].includes(file))
      .filter((file) => /\bchannelOr404\(/.test(readFileSync(join(ADMIN_ROOT, file), "utf8")))
    expect(bare).toEqual([])
  })

  it("stock adjust and media delete check the record's channels", () => {
    for (const file of ["stock/index.ts", "media/index.ts"]) {
      expect(readFileSync(join(ADMIN_ROOT, file), "utf8")).toMatch(/\bassertRecordAccess\(/)
    }
  })
})
