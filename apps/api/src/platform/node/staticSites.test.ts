import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { createServer, request, type Server } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { createStaticSites, isApiPath, type StaticSites } from "./staticSites"

type Reply = {
  status: number
  headers: Record<string, string | string[] | undefined>
  body: string
}

let server: Server | undefined
let root: string | undefined
let sites: StaticSites | undefined

/** Real HTTP server, so the raw URL (including `..`) reaches the handler unnormalized. */
async function start(admin?: string, storefront?: string): Promise<number> {
  sites = createStaticSites({ adminDir: admin, storefrontDir: storefront })
  if (!sites) throw new Error("expected static sites")
  const current = sites
  // Mirrors `server.ts`: a reserved path falls through to the Hono listener.
  server = createServer((req, res) => {
    void current.handle(req, res).then((handled) => {
      if (handled) return
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" })
      res.end("hono")
    })
  })
  await new Promise<void>((ready) => server?.listen(0, "127.0.0.1", ready))
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("no port")
  return address.port
}

function get(port: number, path: string, method = "GET"): Promise<Reply> {
  return new Promise((resolveReply, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method }, (res) => {
      const chunks: Buffer[] = []
      res.on("data", (chunk: Buffer) => chunks.push(chunk))
      res.on("end", () =>
        resolveReply({
          status: res.statusCode ?? 0,
          headers: res.headers,
          body: Buffer.concat(chunks).toString("utf8"),
        }),
      )
    })
    req.on("error", reject)
    req.end()
  })
}

async function tempDir(): Promise<string> {
  root = await mkdtemp(join(tmpdir(), "openmers-sites-"))
  return root
}

afterEach(async () => {
  if (server) {
    const closing = server
    server = undefined
    await new Promise<void>((closed) => closing.close(() => closed()))
  }
  if (root) await rm(root, { recursive: true, force: true })
  root = undefined
  sites = undefined
})

describe("isApiPath", () => {
  it("reserves the API prefixes and leaves site paths alone", () => {
    for (const path of ["/api", "/api/x", "/rpc/admin", "/hooks/payments/x", "/healthz"]) {
      expect(isApiPath(path)).toBe(true)
    }
    for (const path of ["/", "/admin", "/products/x", "/apix"]) {
      expect(isApiPath(path)).toBe(false)
    }
  })
})

describe("admin site", () => {
  async function adminDir(): Promise<string> {
    const dir = await tempDir()
    await mkdir(join(dir, "assets"), { recursive: true })
    await writeFile(join(dir, "index.html"), "<!doctype html><div id=app></div>")
    await writeFile(join(dir, "assets", "index-abc.js"), "console.log('admin')")
    await writeFile(join(dir, "robots.txt"), "User-agent: *")
    return dir
  }

  it("serves hashed assets with an immutable cache and a JavaScript type", async () => {
    const port = await start(await adminDir())
    const reply = await get(port, "/admin/assets/index-abc.js")
    expect(reply.status).toBe(200)
    expect(reply.headers["content-type"]).toContain("text/javascript")
    expect(reply.headers["cache-control"]).toBe("public, max-age=31536000, immutable")
    expect(reply.body).toBe("console.log('admin')")
  })

  it("serves the shell with no-cache and SPA fallback for route-shaped paths", async () => {
    const port = await start(await adminDir())
    for (const path of ["/admin", "/admin/", "/admin/products/42"]) {
      const reply = await get(port, path)
      expect(reply.status).toBe(200)
      expect(reply.headers["content-type"]).toContain("text/html")
      expect(reply.headers["cache-control"]).toBe("no-cache")
      expect(reply.body).toContain("id=app")
    }
  })

  it("does not fall back to the shell for a missing file with an extension", async () => {
    const port = await start(await adminDir())
    const reply = await get(port, "/admin/assets/missing.js")
    expect(reply.status).toBe(404)
    expect(reply.body).toBe("Not found")
  })

  it("rejects directory traversal, plain and percent-encoded", async () => {
    const dir = await adminDir()
    const outside = await mkdtemp(join(tmpdir(), "openmers-outside-"))
    await writeFile(join(outside, "secret.txt"), "outside")
    try {
      const port = await start(dir)
      const name = outside.split("/").pop()
      for (const path of [
        `/admin/../${name}/secret.txt`,
        `/admin/%2e%2e/${name}/secret.txt`,
        "/admin/../../etc/passwd",
      ]) {
        const reply = await get(port, path)
        expect(reply.status).toBe(404)
        expect(reply.body).not.toContain("outside")
      }
    } finally {
      await rm(outside, { recursive: true, force: true })
    }
  })

  it("only answers GET and HEAD", async () => {
    const port = await start(await adminDir())
    expect((await get(port, "/admin/index.html", "HEAD")).status).toBe(200)
    expect((await get(port, "/admin", "POST")).status).toBe(405)
  })
})

describe("storefront site", () => {
  async function storefrontDir(): Promise<string> {
    const dir = await tempDir()
    await mkdir(join(dir, "client", "_astro"), { recursive: true })
    await mkdir(join(dir, "server"), { recursive: true })
    await writeFile(join(dir, "client", "_astro", "app.css"), "body{}")
    await writeFile(
      join(dir, "server", "entry.mjs"),
      `export const handler = (req, res, next) => {
        if (req.url.startsWith("/products/")) {
          res.writeHead(200, { "content-type": "text/html; charset=utf-8" })
          res.end("product:" + req.url)
          return
        }
        next()
      }`,
    )
    return dir
  }

  it("serves client assets with an immutable cache", async () => {
    const port = await start(undefined, await storefrontDir())
    const reply = await get(port, "/_astro/app.css")
    expect(reply.status).toBe(200)
    expect(reply.headers["content-type"]).toContain("text/css")
    expect(reply.headers["cache-control"]).toBe("public, max-age=31536000, immutable")
  })

  it("delegates other paths to the storefront handler and 404s unmatched routes", async () => {
    const port = await start(undefined, await storefrontDir())
    const product = await get(port, "/products/shoe")
    expect(product.status).toBe(200)
    expect(product.body).toBe("product:/products/shoe")

    const missing = await get(port, "/nothing")
    expect(missing.status).toBe(404)
  })

  it("passes API paths back to Hono", async () => {
    const port = await start(undefined, await storefrontDir())
    const reply = await get(port, "/api/openapi.json")
    expect(reply.status).toBe(404)
    // Hono owns the path, so the site handler wrote nothing and the listener fell back.
    expect(reply.body).toBe("hono")
  })
})

describe("createStaticSites", () => {
  it("is disabled when neither directory is configured", () => {
    expect(createStaticSites({})).toBeUndefined()
  })

  it("404s non-reserved paths when only the admin is configured", async () => {
    const dir = await tempDir()
    await writeFile(join(dir, "index.html"), "<!doctype html>")
    const port = await start(dir)
    expect((await get(port, "/somewhere")).status).toBe(404)
  })
})
