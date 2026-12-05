#!/usr/bin/env node
// Tree-shaking budget (docs/yol-haritasi/01 §4.15): import only `Button` from the ui barrel,
// build it with Vite in library mode (SSR off), and gate the gzipped output. If the barrel stops
// tree-shaking, this single import drags the whole package in and the budget breaks.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { gzipSync } from "node:zlib"

// measured 2026-12-05 with `sideEffects` set: Button-only entry gzips to 12.4 KB (54 KB without it); 1.5x rounded up = 19 KB.
const BUDGET_BYTES = 19 * 1024

const uiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const work = mkdtempSync(join(tmpdir(), "openmers-ui-size-"))
const entry = join(work, "entry.tsx")
const outDir = join(work, "dist")

writeFileSync(
  entry,
  `import { Button } from ${JSON.stringify(join(uiRoot, "src/index.ts"))}\nexport { Button }\n`,
)

async function main() {
  const { build } = await import("vite")
  await build({
    root: uiRoot,
    configFile: false,
    logLevel: "silent",
    esbuild: { jsx: "automatic" },
    build: {
      ssr: false,
      outDir,
      emptyOutDir: true,
      minify: "esbuild",
      lib: { entry, formats: ["es"], fileName: () => "button.js" },
      rollupOptions: { external: [/^react($|\/)/, /^react-dom($|\/)/] },
    },
  })
  const output = readFileSync(join(outDir, "button.js"))
  const gzipBytes = gzipSync(output, { level: 9 }).length
  const kb = (gzipBytes / 1024).toFixed(1)
  console.log(`ui tree-shaking: Button ${kb} KB gzip (budget ${BUDGET_BYTES / 1024} KB)`)
  if (gzipBytes > BUDGET_BYTES) {
    console.error(
      `FAIL: Button entry exceeds the tree-shaking budget (${gzipBytes} > ${BUDGET_BYTES})`,
    )
    process.exitCode = 1
  }
}

try {
  await main()
} finally {
  rmSync(work, { recursive: true, force: true })
}
