import node from "@astrojs/node"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "astro/config"

// Server-rendered storefront; no client JavaScript is needed to browse. The API's Node entry mounts
// this handler in the same process (`07-isletme/01-self-host`), so middleware mode is used: the
// standalone adapter would start a second listener on import.
export default defineConfig({
  output: "server",
  adapter: node({ mode: "middleware" }),
  server: { port: 4321 },
  // Behind a proxy Astro's own origin check compares against the wrong URL; middleware.ts does it.
  security: { checkOrigin: false },
  vite: { plugins: [tailwindcss()] },
})
