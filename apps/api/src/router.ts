import { createRouterClient, type RouterClient } from "@orpc/server"
import type { ApiInitialContext } from "./orpc/base"
import { catalogRouter } from "./shop/catalog"

/**
 * The oRPC router: the catalog reads not yet moved to Hono (the other Shop areas are served by the Hono
 * RPC app, `rpc/index.ts`). `createApiClient` below calls it in-process without a network hop.
 */
export const router = {
  shop: {
    catalog: catalogRouter,
  },
}

export type ApiRouter = typeof router

/** In-process client type of the router; the context is bound once in `createApiClient`. */
export type ApiClient = RouterClient<ApiRouter>

/** Calls the real router and its root middleware without a network hop; used by storefront SSR. */
export function createApiClient(context: ApiInitialContext): ApiClient {
  return createRouterClient(router, { context })
}
