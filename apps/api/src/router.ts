import { createRouterClient, type RouterClient } from "@orpc/server"
import { adminRouter } from "./admin"
import type { ApiInitialContext } from "./orpc/base"
import { accountRouter } from "./shop/account"
import { cartRouter } from "./shop/cart"
import { catalogRouter } from "./shop/catalog"
import { checkoutRouter } from "./shop/checkout"
import { getHealth } from "./shop/health/get"
import { ordersRouter } from "./shop/orders"
import { returnsRouter } from "./shop/returns"
import { uploadsRouter } from "./shop/uploads"

/**
 * The implemented router: same shape as the contract. Storefront SSR calls it in-process through
 * `createApiClient` below, so a server render does not go over HTTP (`02-api-ve-istek-baglami` §11).
 */
export const router = {
  shop: {
    health: getHealth,
    account: accountRouter,
    catalog: catalogRouter,
    cart: cartRouter,
    checkout: checkoutRouter,
    orders: ordersRouter,
    returns: returnsRouter,
    uploads: uploadsRouter,
  },
  admin: adminRouter,
}

export type ApiRouter = typeof router

/** In-process client type of the router; the context is bound once in `createApiClient`. */
export type ApiClient = RouterClient<ApiRouter>

/** Calls the real router and its root middleware without a network hop; used by storefront SSR. */
export function createApiClient(context: ApiInitialContext): ApiClient {
  return createRouterClient(router, { context })
}
