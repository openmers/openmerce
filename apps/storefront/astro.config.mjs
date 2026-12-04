import node from "@astrojs/node"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "astro/config"

// Server-rendered storefront; no client JavaScript is needed to browse.
export default defineConfig({
  output: "server",
  adapter: node({ mode: "standalone" }),
  server: { port: 4321 },
  vite: { plugins: [tailwindcss()] },
})
