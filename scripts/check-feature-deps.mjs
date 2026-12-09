#!/usr/bin/env node
// Enforces the feature dependency manifest (packages/core/src/features/dependencies.ts)
// and keeps browser packages free of server code. Plain Node, no dependencies.
// Usage: node scripts/check-feature-deps.mjs [--print]  (--print dumps the derived graph)
import { readdirSync, readFileSync, statSync } from "node:fs"
import { builtinModules } from "node:module"
import { dirname, join, relative, resolve, sep } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const SOURCE = /\.(ts|tsx|mts|js|mjs|svelte|astro)$/
const TEST = /(\.test\.|\.spec\.|[\\/]__tests__[\\/]|[\\/]__testing__[\\/]|[\\/]test[\\/])/
const IMPORT =
  /(?:^|[\s;])(?:import|export)\s[^"']*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|^\s*import\s*["']([^"']+)["']/gm
const BUILTINS = new Set(builtinModules)
const SERVER_PACKAGES = ["@openmers/core", "@openmers/db", "@openmers/api-app"]

function walk(dir, out = []) {
  let entries
  try {
    entries = readdirSync(dir)
  } catch {
    return out
  }
  for (const name of entries) {
    if (name === "node_modules" || name === "dist" || name === "build") continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, out)
    else if (SOURCE.test(name) && !name.endsWith(".d.ts")) out.push(path)
  }
  return out
}

// `import type ... from "x"`: erased at build time, so it ships no server code to the browser.
const TYPE_IMPORT = /^\s*import\s+type\s[^"']*?from\s*["'][^"']+["']/gm

export function importsOf(file, { valuesOnly = false } = {}) {
  const raw = readFileSync(file, "utf8")
  const text = valuesOnly ? raw.replace(TYPE_IMPORT, "") : raw
  const specs = []
  for (const m of text.matchAll(IMPORT)) specs.push(m[1] ?? m[2] ?? m[3])
  return specs
}

/** Feature-to-feature imports derived from source: { edges: {a: Set}, internal: [...] }. */
export function deriveGraph(featuresDir) {
  const features = readdirSync(featuresDir).filter(
    (n) => !n.startsWith("__") && statSync(join(featuresDir, n)).isDirectory(),
  )
  const edges = Object.fromEntries(features.map((f) => [f, new Set()]))
  const internal = []
  for (const from of features) {
    for (const file of walk(join(featuresDir, from))) {
      if (TEST.test(file)) continue
      for (const spec of importsOf(file)) {
        if (!spec.startsWith(".")) continue
        const rel = relative(featuresDir, resolve(dirname(file), spec)).split(sep)
        const to = rel[0]
        if (to === ".." || to === from || !features.includes(to)) continue
        edges[from].add(to)
        // Public entry is the feature's index.ts, i.e. "../<to>" or "../<to>/index".
        const viaIndex = rel.length === 1 || (rel.length === 2 && rel[1] === "index")
        if (!viaIndex) internal.push({ file: relative(process.cwd(), file), spec })
      }
    }
  }
  return { features, edges, internal }
}

/** Returns each dependency cycle once, as ["a", "b", "a"]. */
export function findCycles(deps) {
  const cycles = new Map()
  const visit = (node, stack) => {
    const at = stack.indexOf(node)
    if (at !== -1) {
      const loop = stack.slice(at)
      const start = loop.indexOf([...loop].sort()[0])
      const norm = [...loop.slice(start), ...loop.slice(0, start)]
      cycles.set(norm.join(">"), [...norm, norm[0]])
      return
    }
    for (const next of deps[node] ?? []) visit(next, [...stack, node])
  }
  for (const node of Object.keys(deps)) visit(node, [])
  return [...cycles.values()]
}

/** Client-only filter: `client/**` and `*.client.ts(x)`; the rest is server-rendered. */
function isClientFile(dir, file) {
  const rel = relative(dir, file).split(sep)
  return rel[0] === "client" || /\.client\.tsx?$/.test(file)
}

/**
 * Browser-safety: no server packages, no apps/api, no Node built-ins (type-only imports are allowed).
 * A dir entry is a path or `{ dir, clientOnly }`; client-only entries skip server-rendered files.
 */
export function browserLeaks(dirs, apiDir) {
  const leaks = []
  for (const entry of dirs) {
    const { dir, clientOnly = false } = typeof entry === "string" ? { dir: entry } : entry
    for (const file of walk(dir)) {
      if (TEST.test(file)) continue
      if (clientOnly && !isClientFile(dir, file)) continue
      for (const spec of importsOf(file, { valuesOnly: true })) {
        const bare = spec.startsWith("node:") ? spec.slice(5) : spec.split("/")[0]
        const server = SERVER_PACKAGES.some((p) => spec === p || spec.startsWith(`${p}/`))
        const builtin = spec.startsWith("node:") || BUILTINS.has(bare)
        const api =
          spec.startsWith(".") && !relative(apiDir, resolve(dirname(file), spec)).startsWith("..")
        if (server || builtin || api) leaks.push(`${relative(process.cwd(), file)} -> ${spec}`)
      }
    }
  }
  return leaks
}

/** Full check; returns a list of human-readable errors (empty = pass). */
export function check({ featuresDir, declared, allowedCycles = [], browserDirs, apiDir }) {
  const errors = []
  const { edges } = deriveGraph(featuresDir)
  for (const [from, tos] of Object.entries(edges)) {
    if (!(from in declared)) errors.push(`feature "${from}" missing from dependencies.ts`)
    for (const to of tos) {
      if (!declared[from]?.includes(to)) errors.push(`undeclared import: ${from} -> ${to}`)
    }
  }
  const allowed = new Set(allowedCycles.map((c) => c.join(">")))
  for (const cycle of findCycles(declared)) {
    if (!allowed.has(cycle.join(">"))) errors.push(`dependency cycle: ${cycle.join(" -> ")}`)
  }
  for (const leak of browserLeaks(browserDirs, apiDir)) errors.push(`browser leak: ${leak}`)
  return errors
}

async function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
  const featuresDir = join(root, "packages/core/src/features")
  if (process.argv.includes("--print")) {
    const { edges, internal } = deriveGraph(featuresDir)
    for (const [f, tos] of Object.entries(edges)) console.log(`${f}: ${[...tos].sort().join(", ")}`)
    console.log(`cycles: ${JSON.stringify(findCycles(edges))}`)
    console.log(`internal imports: ${internal.length}`)
    return
  }
  const manifest = await import(pathToFileURL(join(featuresDir, "dependencies.ts")).href)
  const errors = check({
    featuresDir,
    declared: manifest.featureDependencies,
    allowedCycles: manifest.allowedCycles,
    browserDirs: [
      ...["packages/contract/src", "packages/ui/src", "apps/admin/src"].map((d) => join(root, d)),
      // Storefront client code only: `client/**` and `*.client.ts(x)`; `.astro` pages stay server-side.
      { dir: join(root, "apps/storefront/src"), clientOnly: true },
    ],
    apiDir: join(root, "apps/api"),
  })
  for (const e of errors) console.error(e)
  if (errors.length) process.exit(1)
  const { internal } = deriveGraph(featuresDir)
  console.log(
    `check:deps ok (${internal.length} cross-feature imports bypass index.ts, not enforced)`,
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
