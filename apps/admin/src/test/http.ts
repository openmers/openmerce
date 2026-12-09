import { RPCSerializer } from "@orpc/client"
import { vi } from "vitest"

/** Thrown from a handler to answer with an oRPC error body, as the API's RPC handler does. */
export class ApiFail {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {}
}

type Handler = (input: unknown) => unknown
export type Call = { path: string; input: unknown; credentials?: RequestCredentials }

const serializer = new RPCSerializer()

/** Paths the API serves from its Hono RPC app: plain JSON in and out, `{ code, message }` errors. */
const HONO_PATHS = new Set([
  "admin.menus.list",
  "admin.menus.get",
  "admin.menus.set",
  "admin.menus.delete",
  "admin.pages.list",
  "admin.pages.get",
  "admin.pages.legalTemplates",
  "admin.pages.create",
  "admin.pages.update",
  "admin.pages.delete",
  "admin.pages.setChannels",
  "admin.posts.list",
  "admin.posts.get",
  "admin.posts.create",
  "admin.posts.update",
  "admin.posts.delete",
  "admin.posts.setChannels",
  "admin.posts.setTags",
  "admin.redirects.list",
  "admin.redirects.create",
  "admin.redirects.delete",
  "admin.redirects.import",
  "admin.postTags.list",
  "admin.postTags.get",
  "admin.postTags.create",
  "admin.postTags.update",
  "admin.postTags.delete",
  "admin.collections.list",
  "admin.collections.get",
  "admin.collections.create",
  "admin.collections.update",
  "admin.collections.delete",
  "admin.collections.move",
  "admin.collections.setChannels",
  "admin.collections.setProducts",
  "admin.collections.addProducts",
  "admin.collections.removeProducts",
  "admin.facets.list",
  "admin.facets.get",
  "admin.facets.create",
  "admin.facets.update",
  "admin.facets.delete",
  "admin.facets.setChannels",
  "admin.facets.values.create",
  "admin.facets.values.update",
  "admin.facets.values.delete",
  "admin.facets.values.setChannels",
  "admin.shippingMethods.list",
  "admin.shippingMethods.get",
  "admin.shippingMethods.create",
  "admin.shippingMethods.update",
  "admin.shippingMethods.delete",
  "admin.shippingMethods.setChannels",
  "admin.paymentMethods.list",
  "admin.paymentMethods.get",
  "admin.paymentMethods.create",
  "admin.paymentMethods.update",
  "admin.paymentMethods.delete",
  "admin.paymentMethods.setChannels",
  "admin.promotions.list",
  "admin.promotions.get",
  "admin.promotions.create",
  "admin.promotions.update",
  "admin.promotions.delete",
  "admin.promotions.setChannels",
])

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

/**
 * Replaces `fetch` at the HTTP boundary: `/rpc/admin/me` → `handlers["admin.me"]`. The wire format is
 * produced by oRPC's own serializer (plain JSON for `HONO_PATHS`), so the real client decodes it.
 * Unknown paths answer 404.
 */
export function mockApi(handlers: Record<string, Handler>) {
  const calls: Call[] = []
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url, "http://admin.test").pathname
      .replace(/^\/rpc\//, "")
      .replace(/\//g, ".")
    const hono = HONO_PATHS.has(path)
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined
    const input = body === undefined || hono ? body : serializer.deserialize(body)
    calls.push({ path, input, credentials: init?.credentials })
    const handler = handlers[path]
    if (!handler) return json({ ok: false, code: "NOT_FOUND" }, 404)
    try {
      const output = await handler(input)
      return json(hono ? output : serializer.serialize(output), 200)
    } catch (error) {
      if (!(error instanceof ApiFail)) throw error
      if (hono) return json({ code: error.code, message: error.code }, error.status)
      const payload = { defined: false, code: error.code, message: error.code }
      return json(serializer.serialize(payload), error.status)
    }
  })
  vi.stubGlobal("fetch", fetchMock)
  return { calls, callsTo: (path: string) => calls.filter((call) => call.path === path) }
}

export const unauthenticated = () => {
  throw new ApiFail("UNAUTHENTICATED", 401)
}

export function me(permissions: string[]) {
  return () => ({ admin: { id: "adm_1", name: "Ada", email: "ada@example.com" }, permissions })
}
