import { insertChannel } from "@openmers/core"
import { createAdminUser } from "@openmers/test-utils"
import { servedByRpcApp } from "../../rpc"
import type { Json } from "../agent/__testing__/harness"
import {
  cookieOf,
  type H,
  HOST,
  harness,
  NOW,
  pair,
  setupAndLogin,
} from "../products/__testing__/harness"

export const WHOLESALE = {
  publicId: "chn_wholesale",
  code: "wholesale",
  type: "b2b" as const,
  defaultCurrency: "EUR",
  currencies: ["EUR"],
  defaultLang: "en",
  langs: ["en"],
}

export const channelId = (h: { sqlite: H["sqlite"] }, publicId: string) =>
  (
    h.sqlite.write.prepare("SELECT id FROM channels WHERE public_id = ?").get(publicId) as {
      id: number
    }
  ).id

/**
 * A main channel with a signed-in owner (all channels) and an admin whose only role is bound to the
 * wholesale channel. `asB` calls with that admin's session and the wholesale channel header.
 */
export async function twoChannels() {
  const h = await harness()
  h.setup()
  await insertChannel(h.platform, WHOLESALE, NOW)
  const owner = await setupAndLogin(h)
  await createAdminUser(h.sqlite.write, {
    publicId: "adm_wholesale",
    name: "Wholesale",
    email: "wholesale@example.com",
    password: "wholesale-123",
    role: {
      code: "wholesale_all",
      permissions: [
        "settings:read",
        "settings:write",
        "promotions:read",
        "promotions:write",
        "products:read",
        "products:write",
        "products:delete",
        "channels:read",
        "channels:write",
        "themes:read",
        "themes:write",
        "stock:read",
        "stock:write",
        "media:read",
        "media:write",
      ],
      channelId: channelId(h, "chn_wholesale"),
    },
    now: NOW,
  })
  const login = await h.call("auth/login", {
    email: "wholesale@example.com",
    password: "wholesale-123",
  })
  const b = pair(cookieOf(login))
  /** `path` is relative to `/rpc/admin`; a migrated Hono route takes a plain body, the rest `{ json }`. */
  const send = async (path: string, input: unknown, headers: Record<string, string> = {}) => {
    const hono = servedByRpcApp(["admin", ...path.split("/")])
    const res = await h.app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(hono ? input : { json: input }),
    })
    const parsed = (await res.json()) as { json?: Json } & Json
    return { status: res.status, body: (hono ? parsed : parsed.json) as Json }
  }
  const asB = (path: string, input: unknown) =>
    send(path, input, { cookie: b, "x-openmers-channel": "wholesale" })
  const asOwner = (path: string, input: unknown) => send(path, input, { cookie: owner })
  return { h, b, asB, asOwner, send }
}
