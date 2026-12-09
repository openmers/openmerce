#!/usr/bin/env node
// Self-test for check-feature-deps.mjs against fixtures that contain each kind of violation.
import assert from "node:assert/strict"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { check } from "./check-feature-deps.mjs"

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "__fixtures__/feature-deps")
const base = {
  featuresDir: join(fixtures, "features"),
  declared: { a: ["b"], b: ["a"], c: [] },
  browserDirs: [join(fixtures, "browser")],
  apiDir: join(fixtures, "api"),
}

const errors = check(base)
assert.ok(errors.includes("undeclared import: c -> a"), "catches undeclared import")
assert.ok(errors.includes("dependency cycle: a -> b -> a"), "catches dependency cycle")
assert.ok(
  errors.some((e) => e.endsWith("leak.ts -> node:fs")),
  "catches Node built-in in browser",
)
assert.ok(
  errors.some((e) => e.endsWith("-> @openmers/db")),
  "catches server package in browser",
)

assert.ok(
  !errors.some((e) => e.includes("typeOnly.ts")),
  "allows a type-only import of server code in browser",
)

const clientErrors = check({
  ...base,
  declared: { a: ["b"], b: ["a"], c: ["a"] },
  allowedCycles: [["a", "b", "a"]],
  browserDirs: [{ dir: join(fixtures, "browser-client"), clientOnly: true }],
})
assert.ok(
  clientErrors.some((e) => e.endsWith("client/leak.ts -> node:fs")),
  "catches Node built-in in storefront client code",
)
assert.ok(
  clientErrors.some((e) => e.endsWith("widget.client.ts -> @openmers/core")),
  "catches server package in *.client.ts",
)
assert.ok(
  !clientErrors.some((e) => e.includes("server.ts")),
  "ignores storefront server-rendered files",
)

const declared = { a: ["b"], b: ["a"], c: ["a"] }
const fixed = check({ ...base, declared, browserDirs: [] })
assert.deepEqual(fixed, ["dependency cycle: a -> b -> a"], "only the cycle remains")
const allowed = check({ ...base, declared, browserDirs: [], allowedCycles: [["a", "b", "a"]] })
assert.deepEqual(allowed, [], "allow-listed cycle passes")

console.log("check-feature-deps self-test ok")
