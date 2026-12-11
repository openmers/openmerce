// Guest order link for `order_placed` / `payment_pending`. The outbox row carries only the order id;
// a fresh `otk_` token is issued here, at send time, so the plain token lands in neither the outbox
// payload nor `notification_log` (only its SHA-256 is stored in `order_guest_access`). The base URL
// is the channel's primary domain, never a request header; without one the mail has no link.
import { channelDomains } from "@openmers/db"
import { and, eq } from "drizzle-orm"
import type { Platform } from "../../../platform"
import { issueGuestToken } from "../../orders/queries/getGuestOrder"

/** Storefront page that reads `?token=` and shows the order through `shop.orders.guest`. */
export const GUEST_ORDER_PATH = "/order"

const LINKED_TYPES: ReadonlySet<string> = new Set(["order_placed", "payment_pending"])

export async function withOrderLink(
  ctx: { platform: Pick<Platform, "db" | "atomic">; now: number },
  input: { type: string; salesChannelId: number; data: unknown },
): Promise<unknown> {
  if (!LINKED_TYPES.has(input.type) || typeof input.data !== "object" || input.data === null) {
    return input.data
  }
  const data = input.data as Record<string, unknown>
  if (typeof data.order !== "string" || data.order.length === 0) return input.data
  const [primary] = await ctx.platform.db
    .select({ domain: channelDomains.domain })
    .from(channelDomains)
    .where(
      and(eq(channelDomains.channelId, input.salesChannelId), eq(channelDomains.isPrimary, true)),
    )
    .limit(1)
  if (!primary) return input.data
  // shortcut: a retried send issues another token for the same order; tokens are revocable rows.
  const url = new URL(GUEST_ORDER_PATH, `https://${primary.domain}`)
  url.searchParams.set("token", await issueGuestToken(ctx, data.order))
  return { ...data, url: url.toString() }
}
