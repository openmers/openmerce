import type { contract } from "@openmers/contract"
import { createORPCClient } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"
import type { ContractRouterClient } from "@orpc/contract"
import { createTanstackQueryUtils } from "@orpc/tanstack-query"
import { queryOptions } from "@tanstack/react-query"
import { type ClientResponse, hc, type InferRequestType, type InferResponseType } from "hono/client"
// Type-only: erased from the bundle, so no server code ships to the browser.
import type { RpcApp } from "../../../api/src/rpc"
import { channelHeaders } from "./channel"

export type ApiClient = ContractRouterClient<typeof contract>

const baseUrl = (import.meta.env.VITE_API_BASE ?? "/rpc") as `/${string}`
// Session cookie (`om_a`) travels with every call; JSON bodies need no extra CSRF header.
const withCookies: typeof fetch = (url, init) =>
  globalThis.fetch(url, { ...init, credentials: "include" })

const link = new RPCLink({
  url: baseUrl,
  headers: () => channelHeaders(),
  fetch: withCookies,
})

/** Typed Admin API client (contract-only types; no server code in the bundle). */
export const api: ApiClient = createORPCClient(link)

/** TanStack Query helpers: `orpc.admin.products.list.queryOptions({ input })`. */
export const orpc = createTanstackQueryUtils(api)

/** Error answered by a Hono RPC route (`{ code, message, data }`) or by the API shell (`{ code }`). */
export class RpcError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly data?: unknown,
  ) {
    super(code)
  }
}

const client = hc<RpcApp>(baseUrl, { fetch: withCookies, headers: () => channelHeaders() })

type Post = { $post: (args: never) => Promise<ClientResponse<unknown>> }

async function unwrap(res: Response): Promise<unknown> {
  const body: unknown = await res.json().catch(() => null)
  if (res.ok) return body
  const failure = (body ?? {}) as { code?: unknown; data?: unknown }
  throw new RpcError(String(failure.code ?? "INTERNAL"), res.status, failure.data)
}

/**
 * One Hono RPC route as a callable with the oRPC query helpers' shape: `rpc.admin.x.y(input)`,
 * `.queryOptions({ input })` and `.key()`. Keys match the oRPC ones, so invalidation works across both.
 */
function procedure<E extends Post>(path: string[], endpoint: E) {
  type Input = InferRequestType<E["$post"]> extends { json: infer I } ? I : undefined
  type Output = InferResponseType<E["$post"], 200>
  const send = endpoint.$post as (args?: unknown) => Promise<ClientResponse<unknown>>
  const call = async (input?: Input): Promise<Output> =>
    (await unwrap(
      (await send(input === undefined ? undefined : { json: input })) as Response,
    )) as Output
  return Object.assign(call, {
    key: (options?: { input?: Input }) =>
      options ? [path, { input: options.input, type: "query" }] : [path],
    queryOptions: (options: { input?: Input } = {}) =>
      queryOptions({
        queryKey: [path, { input: options.input, type: "query" }],
        queryFn: () => call(options.input),
      }),
  })
}

const menus = client.admin.menus
const pages = client.admin.pages
const posts = client.admin.posts
const redirects = client.admin.redirects
const postTags = client.admin["post-tags"]
const collections = client.admin.collections
const facets = client.admin.facets
const shippingMethods = client.admin.shippingMethods
const paymentMethods = client.admin.paymentMethods
const promotions = client.admin.promotions

/** Hono RPC routes (migrated from oRPC one area at a time). */
export const rpc = {
  admin: {
    menus: {
      key: () => [["admin", "menus"]],
      list: procedure(["admin", "menus", "list"], menus.list),
      get: procedure(["admin", "menus", "get"], menus.get),
      set: procedure(["admin", "menus", "set"], menus.set),
      delete: procedure(["admin", "menus", "delete"], menus.delete),
    },
    pages: {
      key: () => [["admin", "pages"]],
      list: procedure(["admin", "pages", "list"], pages.list),
      get: procedure(["admin", "pages", "get"], pages.get),
      legalTemplates: procedure(["admin", "pages", "legalTemplates"], pages.legalTemplates),
      create: procedure(["admin", "pages", "create"], pages.create),
      update: procedure(["admin", "pages", "update"], pages.update),
      delete: procedure(["admin", "pages", "delete"], pages.delete),
      setChannels: procedure(["admin", "pages", "setChannels"], pages.setChannels),
    },
    posts: {
      key: () => [["admin", "posts"]],
      list: procedure(["admin", "posts", "list"], posts.list),
      get: procedure(["admin", "posts", "get"], posts.get),
      create: procedure(["admin", "posts", "create"], posts.create),
      update: procedure(["admin", "posts", "update"], posts.update),
      delete: procedure(["admin", "posts", "delete"], posts.delete),
      setChannels: procedure(["admin", "posts", "setChannels"], posts.setChannels),
      setTags: procedure(["admin", "posts", "setTags"], posts.setTags),
    },
    redirects: {
      key: () => [["admin", "redirects"]],
      list: procedure(["admin", "redirects", "list"], redirects.list),
      create: procedure(["admin", "redirects", "create"], redirects.create),
      delete: procedure(["admin", "redirects", "delete"], redirects.delete),
      import: procedure(["admin", "redirects", "import"], redirects.import),
    },
    postTags: {
      key: () => [["admin", "postTags"]],
      list: procedure(["admin", "postTags", "list"], postTags.list),
      get: procedure(["admin", "postTags", "get"], postTags.get),
      create: procedure(["admin", "postTags", "create"], postTags.create),
      update: procedure(["admin", "postTags", "update"], postTags.update),
      delete: procedure(["admin", "postTags", "delete"], postTags.delete),
    },
    collections: {
      key: () => [["admin", "collections"]],
      list: procedure(["admin", "collections", "list"], collections.list),
      get: procedure(["admin", "collections", "get"], collections.get),
      create: procedure(["admin", "collections", "create"], collections.create),
      update: procedure(["admin", "collections", "update"], collections.update),
      delete: procedure(["admin", "collections", "delete"], collections.delete),
      move: procedure(["admin", "collections", "move"], collections.move),
      setChannels: procedure(["admin", "collections", "setChannels"], collections.setChannels),
      setProducts: procedure(["admin", "collections", "setProducts"], collections.setProducts),
      addProducts: procedure(["admin", "collections", "addProducts"], collections.addProducts),
      removeProducts: procedure(
        ["admin", "collections", "removeProducts"],
        collections.removeProducts,
      ),
    },
    facets: {
      key: () => [["admin", "facets"]],
      list: procedure(["admin", "facets", "list"], facets.list),
      get: procedure(["admin", "facets", "get"], facets.get),
      create: procedure(["admin", "facets", "create"], facets.create),
      update: procedure(["admin", "facets", "update"], facets.update),
      delete: procedure(["admin", "facets", "delete"], facets.delete),
      setChannels: procedure(["admin", "facets", "setChannels"], facets.setChannels),
      values: {
        create: procedure(["admin", "facets", "values", "create"], facets.values.create),
        update: procedure(["admin", "facets", "values", "update"], facets.values.update),
        delete: procedure(["admin", "facets", "values", "delete"], facets.values.delete),
        setChannels: procedure(
          ["admin", "facets", "values", "setChannels"],
          facets.values.setChannels,
        ),
      },
    },
    shippingMethods: {
      key: () => [["admin", "shippingMethods"]],
      list: procedure(["admin", "shippingMethods", "list"], shippingMethods.list),
      get: procedure(["admin", "shippingMethods", "get"], shippingMethods.get),
      create: procedure(["admin", "shippingMethods", "create"], shippingMethods.create),
      update: procedure(["admin", "shippingMethods", "update"], shippingMethods.update),
      delete: procedure(["admin", "shippingMethods", "delete"], shippingMethods.delete),
      setChannels: procedure(
        ["admin", "shippingMethods", "setChannels"],
        shippingMethods.setChannels,
      ),
    },
    paymentMethods: {
      key: () => [["admin", "paymentMethods"]],
      list: procedure(["admin", "paymentMethods", "list"], paymentMethods.list),
      get: procedure(["admin", "paymentMethods", "get"], paymentMethods.get),
      create: procedure(["admin", "paymentMethods", "create"], paymentMethods.create),
      update: procedure(["admin", "paymentMethods", "update"], paymentMethods.update),
      delete: procedure(["admin", "paymentMethods", "delete"], paymentMethods.delete),
      setChannels: procedure(
        ["admin", "paymentMethods", "setChannels"],
        paymentMethods.setChannels,
      ),
    },
    promotions: {
      key: () => [["admin", "promotions"]],
      list: procedure(["admin", "promotions", "list"], promotions.list),
      get: procedure(["admin", "promotions", "get"], promotions.get),
      create: procedure(["admin", "promotions", "create"], promotions.create),
      update: procedure(["admin", "promotions", "update"], promotions.update),
      delete: procedure(["admin", "promotions", "delete"], promotions.delete),
      setChannels: procedure(["admin", "promotions", "setChannels"], promotions.setChannels),
    },
  },
}
