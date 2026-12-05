#!/usr/bin/env node
// Self-test for check-admin-ui.mjs against a clean and a deliberately broken fixture.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { checkDirs, scanText } from "./check-admin-ui.mjs"

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "__fixtures__/admin-ui")
const file = (name) => readFileSync(join(fixtures, name), "utf8")

const good = scanText(file("good/page.tsx"))
assert.deepEqual(good, [], "clean file has no hits")

const bad = scanText(file("bad/page.tsx"))
const reason = (text) => bad.some((hit) => hit.reason.includes(text))
assert.ok(reason('banned UI import "@radix-ui/react-slot"'), "catches direct Radix import")
assert.ok(reason('banned UI import "lucide-react"'), "catches lucide-react")
assert.ok(reason('banned UI import "antd"'), "catches a component library")
assert.ok(
  bad.some((hit) => hit.reason.startsWith("raw color value")),
  "catches raw colors",
)
assert.ok(
  bad.some((hit) => hit.reason === 'arbitrary Tailwind value "w-[42rem]"'),
  "catches arbitrary Tailwind values",
)
assert.ok(reason("<style> block"), "catches <style> blocks")
assert.ok(reason("static inline style object"), "catches style={{...}}")

const { hits, fileCount } = checkDirs([fixtures])
assert.equal(fileCount, 2, "*.test.tsx files are skipped")
assert.ok(
  hits.every((hit) => !hit.file.endsWith("page.test.tsx")),
  "test file violations are not reported",
)
assert.ok(
  !hits.some((hit) => hit.reason.includes("data-[state=open]")),
  "arbitrary variants are not values",
)

console.log("check-admin-ui self-test ok")
