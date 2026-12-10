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
  "admin.me",
  "admin.products.list",
  "admin.products.get",
  "admin.products.create",
  "admin.products.createMany",
  "admin.products.upsertMany",
  "admin.products.update",
  "admin.products.delete",
  "admin.products.deleteMany",
  "admin.products.variants.create",
  "admin.products.variants.update",
  "admin.products.variants.remove",
  "admin.onboarding.checklist",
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
  "admin.customers.list",
  "admin.customers.get",
  "admin.customers.mergePreview",
  "admin.customers.merge",
  "admin.customers.anonymize",
  "admin.customers.notes.list",
  "admin.customers.notes.add",
  "admin.customers.notes.update",
  "admin.customers.notes.delete",
  "admin.customers.notes.pin",
  "admin.customers.tags.add",
  "admin.customers.tags.remove",
  "admin.customers.tags.list",
  "admin.customers.tags.rename",
  "admin.media.create",
  "admin.media.confirm",
  "admin.media.list",
  "admin.media.delete",
  "admin.channels.list",
  "admin.channels.get",
  "admin.channels.update",
  "admin.channels.domains.add",
  "admin.channels.domains.remove",
  "admin.channels.domains.setPrimary",
  "admin.outbox.list",
  "admin.outbox.listDead",
  "admin.outbox.requeue",
  "admin.audit.list",
  "admin.system.status",
  "admin.admins.list",
  "admin.admins.get",
  "admin.admins.assign",
  "admin.admins.unassign",
  "admin.admins.setStatus",
  "admin.invites.create",
  "admin.roles.list",
  "admin.roles.get",
  "admin.roles.permissions",
  "admin.roles.create",
  "admin.roles.update",
  "admin.roles.delete",
  "admin.roles.setPermissions",
  "admin.notifications.list",
  "admin.notifications.templates.get",
  "admin.notifications.templates.save",
  "admin.notifications.templates.reset",
  "admin.notifications.preview",
  "admin.notifications.testSend",
  "admin.notifications.settings.update",
  "admin.tax.categories.list",
  "admin.tax.presets.list",
  "admin.tax.presets.use",
  "admin.tax.rates.set",
  "admin.returns.settings.get",
  "admin.returns.settings.update",
  "admin.returns.list",
  "admin.returns.get",
  "admin.returns.create",
  "admin.returns.approve",
  "admin.returns.reject",
  "admin.returns.receive",
  "admin.returns.setShipment",
  "admin.orders.list",
  "admin.orders.get",
  "admin.orders.transition",
  "admin.orders.cancel",
  "admin.orders.notes.list",
  "admin.orders.notes.add",
  "admin.orders.notes.edit",
  "admin.orders.notes.delete",
  "admin.orders.notes.pin",
  "admin.reports.overview",
  "admin.reports.topProducts",
  "admin.reports.lowStock",
  "admin.reports.topCustomers",
  "admin.reports.taxSummary",
  "admin.reports.rebuild",
  "admin.reports.export",
  "admin.stock.locations.list",
  "admin.stock.locations.create",
  "admin.stock.levels.get",
  "admin.stock.levels.adjust",
  "admin.priceLists.list",
  "admin.priceLists.create",
  "admin.priceLists.update",
  "admin.priceLists.delete",
  "admin.prices.get",
  "admin.prices.noPrice",
  "admin.prices.set",
  "admin.fulfillments.list",
  "admin.fulfillments.create",
  "admin.fulfillments.markShipped",
  "admin.fulfillments.markDelivered",
  "admin.fulfillments.cancel",
  "admin.documents.get",
  "admin.documents.batch",
  "admin.payments.capture",
  "admin.payments.refund",
  "admin.payments.confirmTransfer",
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
