import { RpcError } from "@openmers/contract"
import {
  type ApiSurface,
  buildCtx,
  ChannelError,
  type ChannelSnapshot,
  type Ctx,
  type CustomerActor,
  domainStatus,
  type EmailProvider,
  type Platform,
  type UnsubscribeSigner,
} from "@openmers/core"
import type { AdminAuth } from "../auth/adminAuth"
import type { CartSigner } from "../auth/cartToken"
import type { CustomerAuth } from "../auth/customerAuth"
import type { CommerceConfigSource } from "../commerce/config"
import type { AgentRuntime } from "../features/agent/runtime"
import type { AdminGuardResult } from "./adminGuard"

/** Public ids a cacheable handler collected for the response `Cache-Tag` (mutable per request). */
export type CacheParams = {
  /** Product public ids (`prd_...`) returned by the handler; never internal integer ids. */
  products: string[]
  /** Navigation menu public id (`mnu_...`) a menu read rendered; becomes its `menu:` tag. */
  menu?: string
}

/**
 * Request state the shell hands to every RPC route (`02-api-ve-istek-baglami` §6); the route's
 * context middleware (`rpc/context.ts`) builds `Ctx` from it once per request.
 */
export type ApiInitialContext = {
  platform: Platform
  /** In-memory channel table; no query on the anonymous path. */
  snapshot: ChannelSnapshot
  /** Drops the cached channel table after a channel write so the next request reloads it. */
  invalidateChannels: () => void
  api: ApiSurface
  host: string | null
  channelHeader: string | null
  /** `x-openmers-lang`: requested language; falls back to the channel default. */
  lang?: string | null
  /** Configured public origin (`OPENMERS_PUBLIC_URL`); app session `iss` is bound to it. */
  publicUrl?: string
  now: number
  requestId: string
  /** Migration file names shipped with the build; absent when the runtime cannot list them. */
  migrationFiles?: readonly string[]
  /** Better Auth admin instance (built once per app). */
  adminAuth: AdminAuth
  /** Better Auth customer instance (`om_s`), built once per app. */
  customerAuth: CustomerAuth
  reqHeaders: Headers
  /** Whether the request is HTTPS; `Secure` is added to the session cookie accordingly. */
  https: boolean
  /** Promotions, shipping, tax, payment methods in memory (cart and checkout). */
  commerce: CommerceConfigSource
  /** Drops the cached commerce configuration after a promotion write. */
  invalidateCommerce?: () => void
  /** Signs/verifies the guest cart cookie (`om_c`). */
  cartSigner: CartSigner
  /** Signs/verifies one-click unsubscribe tokens of marketing mail. */
  unsubscribeSigner: UnsubscribeSigner
  /** Dev/test only: private/localhost webhook URLs are allowed (`OPENMERS_WEBHOOK_ALLOW_PRIVATE`). */
  webhookAllowPrivate?: boolean
  /** LLM runtime of the admin agent; absent = not configured. */
  agent?: AgentRuntime
  /** Notification e-mail provider; absent = test sends report `skipped_no_provider`. */
  notify?: { email?: EmailProvider; from?: string }
  /** Cacheable handlers append the public ids they returned so `cacheHeaders` can tag the response. */
  cacheParams: CacheParams
  /** Headers (renewed session cookies, `cache-control`) the route copies onto its response. */
  resHeaders?: Headers
}

export type ApiContext = ApiInitialContext & {
  ctx: Ctx
  ctxLoaded: true
  /** Set only in session-authenticated Admin routes. */
  admin?: AdminGuardResult["admin"]
  /** Set only in Admin routes authenticated by a machine key (`Authorization: Bearer`). */
  apiKey?: AdminGuardResult["apiKey"]
  /** Set on the Shop surface when a valid `om_s` session exists. */
  customer?: CustomerActor
}

/** Expected error code → HTTP status of the RPC error body (`rpcOnError`). */
export const errorStatusMap: Record<string, number> = {
  // Domain statuses come from the feature tables in `core`; the API declarations follow.
  ...domainStatus(),
  INVALID_INPUT: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CHANNEL_UNKNOWN: 404,
  CONFLICT: 409,
  LIMIT_EXCEEDED: 409,
  SETUP_REQUIRED: 403,
  SETUP_DONE: 409,
  IDEMPOTENCY_MISMATCH: 409,
  INSUFFICIENT_STOCK: 409,
  CART_CHANGED: 409,
  COUPON_EXHAUSTED: 409,
  INVALID_TRANSITION: 409,
  REFUND_EXCEEDS: 409,
  DOMAIN_LOCKED: 409,
  RATE_LIMITED: 429,
  INTERNAL: 500,
}

function channelError(): RpcError {
  return new RpcError("CHANNEL_UNKNOWN", { message: "kanal çözümlenemedi" })
}

export function buildRequestCtx(context: ApiInitialContext, customer?: CustomerActor | null): Ctx {
  let built: ReturnType<typeof buildCtx>
  try {
    built = buildCtx({
      ...(customer
        ? {
            customer: { id: customer.id, groupIds: customer.groupIds },
            priceListIds: customer.priceListIds,
            actor: { type: "customer" as const, id: customer.id, permissions: new Set<string>() },
          }
        : {}),
      platform: context.platform,
      api: context.api,
      snapshot: context.snapshot,
      host: context.host,
      channelHeader: context.channelHeader,
      lang: context.lang ?? undefined,
      now: context.now,
      requestId: context.requestId,
    })
  } catch (error) {
    if (error instanceof ChannelError) throw channelError()
    throw error
  }
  if (built.kind === "redirect") {
    // Routing happens in the Hono layer; reaching here means the channel table is inconsistent.
    throw new RpcError("CHANNEL_UNKNOWN", { message: "kanal yönlendirmesi" })
  }
  return built.ctx
}

/** Shop resources that are per-person (cookie/session bound): never cached. */
export const PRIVATE_SHOP = new Set([
  "account",
  "backInStock",
  "cart",
  "checkout",
  "orders",
  "reorder",
  "reviews",
  "uploads",
  "wishlist",
])
