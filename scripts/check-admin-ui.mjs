#!/usr/bin/env node
// Guards the admin UI contract (docs/07-istemciler/07-ui-kutuphanesi.md §1.1):
// only `@openmers/ui` / `@openmers/admin-sdk/ui` components and theme tokens, no raw colors,
// no arbitrary Tailwind values and no inline styles. Plain Node, no dependencies.
// Usage: node scripts/check-admin-ui.mjs [dir...]  (default: apps/admin/src)
import { readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const SOURCE = /\.(ts|tsx)$/
const TEST = /\.(test|spec)\./
const DEFAULT_DIRS = ["apps/admin/src"]

// Short, explicit list: packages that duplicate what `@openmers/ui` already provides.
const BANNED_IMPORTS = [
  ["@radix-ui/", "import it through @openmers/ui"],
  ["@headlessui/", "use @openmers/ui components"],
  ["@mui/", "use @openmers/ui components"],
  ["react-icons", "use @openmers/ui/icons"],
  ["lucide-react", "use @openmers/ui/icons"],
  ["antd", "use @openmers/ui components"],
]

const IMPORT =
  /(?:^|[\s;])(?:import|export)\s[^"']*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|^\s*import\s*["']([^"']+)["']/gm
const RAW_COLOR_FN = /\b(?:rgb|rgba|hsl|hsla|oklch)\(/i
const RAW_HEX = /#[0-9a-f]{3,8}\b/gi
const ARBITRARY = /\b[a-z-]+-\[[^\]]+\]/g
const STYLE_BLOCK = /<style\b/i
const INLINE_STYLE = /style=\{\{/

/** `@radix-ui/` matches the scope; `lucide-react` also matches `lucide-react/something`. */
function matchesPackage(spec, entry) {
  const name = entry.replace(/\/$/, "")
  return spec === name || spec.startsWith(`${name}/`)
}

function importSpecs(line) {
  const specs = []
  for (const match of line.matchAll(IMPORT)) specs.push(match[1] ?? match[2] ?? match[3])
  return specs
}

/** `#feed` in `href="#feed"`, `to="#add"` or `/docs#add` is a URL fragment, not a color value. */
function isUrlFragment(line, index) {
  const before = line.slice(0, index)
  return /(?:href|to)\s*=\s*["'][^"']*$/.test(before) || before.endsWith("/")
}

/** Scans one file's text; returns `{ line, reason }` hits (empty = clean). */
export function scanText(text) {
  const hits = []
  text.split(/\r?\n/).forEach((line, index) => {
    const lineNo = index + 1
    for (const spec of importSpecs(line)) {
      const banned = BANNED_IMPORTS.find(([entry]) => matchesPackage(spec, entry))
      if (banned) {
        hits.push({ line: lineNo, reason: `banned UI import "${spec}" (${banned[1]})` })
      }
    }
    const color = line.match(RAW_COLOR_FN)
    if (color) hits.push({ line: lineNo, reason: `raw color value "${color[0]}"` })
    for (const match of line.matchAll(RAW_HEX)) {
      if (!isUrlFragment(line, match.index)) {
        hits.push({ line: lineNo, reason: `raw color value "${match[0]}"` })
      }
    }
    for (const match of line.matchAll(ARBITRARY)) {
      // `data-[state=open]:...` is an arbitrary variant, not an arbitrary value.
      if (line[match.index + match[0].length] === ":") continue
      hits.push({ line: lineNo, reason: `arbitrary Tailwind value "${match[0]}"` })
    }
    if (STYLE_BLOCK.test(line)) hits.push({ line: lineNo, reason: "<style> block" })
    if (INLINE_STYLE.test(line)) hits.push({ line: lineNo, reason: "static inline style object" })
  })
  return hits
}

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
    else if (SOURCE.test(name) && !TEST.test(name)) out.push(path)
  }
  return out
}

/** Full check over the given directories; returns `{ file, line, reason }` hits. */
export function checkDirs(dirs, root = process.cwd()) {
  const hits = []
  const files = dirs.flatMap((dir) => walk(resolve(root, dir)))
  for (const file of files) {
    const text = readFileSync(file, "utf8")
    for (const hit of scanText(text)) hits.push({ file, ...hit })
  }
  return { hits, fileCount: files.length }
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
  const dirs = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT_DIRS
  const { hits, fileCount } = checkDirs(dirs, root)
  for (const hit of hits) {
    console.error(`${relative(root, hit.file)}:${hit.line}: ${hit.reason}`)
  }
  if (hits.length) process.exit(1)
  console.log(`check:admin-ui ok (${fileCount} files)`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
