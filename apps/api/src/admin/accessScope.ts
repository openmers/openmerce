import { getAdminAccess } from "@openmers/contract"
import {
  type CompiledScope,
  loadScope,
  type PolicyResource,
  resolvePermissions,
} from "@openmers/core"
import {
  channels,
  paymentMethodChannels,
  paymentMethods,
  productChannels,
  products,
  productVariants,
  promotionChannels,
  promotions,
  shippingMethodChannels,
  shippingMethods,
} from "@openmers/db"
import { ORPCError } from "@orpc/server"
import { eq, inArray } from "drizzle-orm"
import type { ApiContext } from "../orpc/base"

/**
 * The signed-in admin's record-level scope for one resource. The root middleware sets `admin` for
 * every non-public Admin procedure; reaching here without it is a gate bug, not an anonymous read.
 */
export async function adminScope(
  context: Pick<ApiContext, "admin" | "platform">,
  resource: PolicyResource,
): Promise<CompiledScope> {
  if (!context.admin) throw new ORPCError("UNAUTHENTICATED")
  return loadScope(context.platform.db, context.admin, resource)
}

type Db = ApiContext["platform"]["db"]

/** Channel links of a channel-linked record, looked up by its external key. Variants use their product's. */
const RECORD_CHANNELS = {
  promotions: (db: Db, key: string) =>
    db
      .select({ channelId: promotionChannels.channelId })
      .from(promotionChannels)
      .innerJoin(promotions, eq(promotions.id, promotionChannels.promotionId))
      .where(eq(promotions.publicId, key)),
  shippingMethods: (db: Db, key: string) =>
    db
      .select({ channelId: shippingMethodChannels.channelId })
      .from(shippingMethodChannels)
      .innerJoin(shippingMethods, eq(shippingMethods.id, shippingMethodChannels.shippingMethodId))
      .where(eq(shippingMethods.publicId, key)),
  paymentMethods: (db: Db, key: string) =>
    db
      .select({ channelId: paymentMethodChannels.channelId })
      .from(paymentMethodChannels)
      .innerJoin(paymentMethods, eq(paymentMethods.id, paymentMethodChannels.paymentMethodId))
      .where(eq(paymentMethods.code, key)),
  products: (db: Db, key: string) =>
    db
      .select({ channelId: productChannels.channelId })
      .from(productChannels)
      .innerJoin(products, eq(products.id, productChannels.productId))
      .where(eq(products.publicId, key)),
  variants: (db: Db, key: string) =>
    db
      .select({ channelId: productChannels.channelId })
      .from(productChannels)
      .innerJoin(productVariants, eq(productVariants.productId, productChannels.productId))
      .where(eq(productVariants.publicId, key)),
}

type Procedure = { "~orpc": { meta: Record<PropertyKey, unknown> } }

/**
 * The guard resolves permissions for the request channel only; this checks the record's own channels
 * with the procedure's permission (an assignment with a `null` channel holds it everywhere).
 * - Read (`*:read`): the record has no channel, or the permission is held in at least one of them.
 * - Write: held in every channel the record is linked to (an unlinked record needs only the guard),
 *   and in every channel of `targetChannels` (the new set of a `setChannels` call).
 * `NOT_FOUND` when no linked channel grants it, so the record's existence does not leak. A missing
 * record passes; the core call reports it.
 */
export async function recordDenial(
  context: Pick<ApiContext, "admin" | "platform">,
  procedure: Procedure,
  record: keyof typeof RECORD_CHANNELS,
  key: string,
  targetChannels: readonly string[] = [],
): Promise<"NOT_FOUND" | "FORBIDDEN" | null> {
  if (!context.admin) throw new ORPCError("UNAUTHENTICATED")
  const permission = getAdminAccess(procedure)
  if (!permission) return "FORBIDDEN"
  const { assignments } = context.admin
  const holds = (channelId: number) => resolvePermissions(assignments, channelId).has(permission)

  const linked = (await RECORD_CHANNELS[record](context.platform.db, key)).map((r) => r.channelId)
  if (linked.length > 0 && !linked.some(holds)) return "NOT_FOUND"
  if (permission.endsWith(":read")) return null
  if (!linked.every(holds)) return "FORBIDDEN"
  if (targetChannels.length === 0) return null
  // Unknown channel ids are left to the core call, which rejects them as invalid input.
  const targets = await context.platform.db
    .select({ id: channels.id })
    .from(channels)
    .where(inArray(channels.publicId, [...targetChannels]))
  return targets.every((t) => holds(t.id)) ? null : "FORBIDDEN"
}

/** `recordDenial` for single-record routes: throws the denial as the response error. */
export async function assertRecordAccess(...args: Parameters<typeof recordDenial>): Promise<void> {
  const denial = await recordDenial(...args)
  if (denial) throw new ORPCError(denial)
}
