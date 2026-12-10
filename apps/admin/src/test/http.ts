import { vi } from "vitest"

/** Thrown from a handler to answer with an error body, as the API's RPC routes do. */
export class ApiFail {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly message = code,
  ) {}
}

type Handler = (input: unknown) => unknown
export type Call = { path: string; input: unknown; credentials?: RequestCredentials }

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

/**
 * Replaces `fetch` at the HTTP boundary: `/rpc/admin/me` → `handlers["admin.me"]`, plain JSON in and
 * out like the Hono RPC routes. Unknown paths answer 404.
 */
export function mockApi(handlers: Record<string, Handler>) {
  const calls: Call[] = []
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url, "http://admin.test").pathname
      .replace(/^\/rpc\//, "")
      .replace(/\//g, ".")
    const input = typeof init?.body === "string" ? JSON.parse(init.body) : undefined
    calls.push({ path, input, credentials: init?.credentials })
    const handler = handlers[path]
    if (!handler) return json({ ok: false, code: "NOT_FOUND" }, 404)
    try {
      const output = await handler(input)
      return json(output, 200)
    } catch (error) {
      if (!(error instanceof ApiFail)) throw error
      return json({ code: error.code, message: error.message }, error.status)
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
