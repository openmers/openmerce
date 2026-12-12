import { contract } from "@openmers/contract"
import {
  type CtxActor,
  getReviewsSettings,
  listReviews,
  moderateReview,
  moderateReviews,
  REVIEWS_APP_ID,
  registerAppPermissions,
  replyToReview,
  setReviewsEnabled,
} from "@openmers/core"
import { products, reviews } from "@openmers/db"
import { eq } from "drizzle-orm"
import { Hono } from "hono"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { assertRecordAccess } from "../accessScope"
import { assertGlobalAccess } from "../globalAccess"

// The app's own permission; registered here because the core reviews feature may not import auth.
registerAppPermissions(REVIEWS_APP_ID, ["reviews:moderate"])

const settingsGet = guardOf(contract.admin.reviews.settings.get)
const settingsUpdate = fromContract(contract.admin.reviews.settings.update)
const list = fromContract(contract.admin.reviews.list)
const moderate = fromContract(contract.admin.reviews.moderate)
const moderateMany = fromContract(contract.admin.reviews.moderateMany)
const reply = fromContract(contract.admin.reviews.reply)

function auditActorOf(actor: CtxActor) {
  return actor.type === "admin" || actor.type === "app" || actor.type === "apiKey"
    ? { type: actor.type, id: actor.id }
    : { type: "system" as const }
}

/**
 * A review write is a write on its product. An unknown review passes; the core command reports it.
 */
async function assertReviewAccess(
  rpc: RpcEnv["Variables"]["rpc"],
  procedure: Parameters<typeof assertRecordAccess>[1],
  reviewId: string,
) {
  const [row] = await rpc.platform.db
    .select({ productId: products.publicId })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .where(eq(reviews.publicId, reviewId))
    .limit(1)
  if (row) await assertRecordAccess(rpc, procedure, "products", row.productId)
}

/**
 * Product reviews built-in app (`/rpc/admin/reviews/*`). Reviews have no channel of their own; they
 * follow their product: the list shows reviews of products linked to the request channel, and a
 * status change is a write on the product (held in each of its channels, like a product edit), so an
 * admin bound to one channel cannot hide or publish reviews shown in a channel they do not run.
 */
export const reviewsRoutes = new Hono<RpcEnv>()
  .post("/settings/get", settingsGet, async (c) =>
    c.json(await getReviewsSettings(c.var.rpc.platform.db), 200),
  )
  .post("/settings/update", settingsUpdate.guard, settingsUpdate.input, async (c) => {
    const rpc = c.var.rpc
    // One switch for the whole installation, not per channel.
    assertGlobalAccess(rpc, contract.admin.reviews.settings.update)
    const enabled = c.req.valid("json").enabled
    return c.json(
      await setReviewsEnabled(rpc.platform, enabled, rpc.now, auditActorOf(rpc.ctx.actor)),
      200,
    )
  })
  .post("/list", list.guard, list.input, async (c) => {
    const rpc = c.var.rpc
    const input = c.req.valid("json")
    return c.json(
      await listReviews(rpc.platform, {
        channelId: rpc.ctx.channel.id,
        status: input.status,
        q: input.q,
        rating: input.rating,
        cursor: input.cursor,
        limit: input.limit,
      }),
      200,
    )
  })
  .post("/moderate", moderate.guard, moderate.input, async (c) => {
    const rpc = c.var.rpc
    const input = c.req.valid("json")
    await assertReviewAccess(rpc, contract.admin.reviews.moderate, input.id)
    return c.json(
      await moderateReview(rpc.platform, {
        reviewId: input.id,
        status: input.status,
        actor: auditActorOf(rpc.ctx.actor),
        now: rpc.now,
        requestId: rpc.requestId,
      }),
      200,
    )
  })
  .post("/moderateMany", moderateMany.guard, moderateMany.input, async (c) => {
    const rpc = c.var.rpc
    const input = c.req.valid("json")
    for (const id of new Set(input.ids)) {
      await assertReviewAccess(rpc, contract.admin.reviews.moderateMany, id)
    }
    return c.json(
      await moderateReviews(rpc.platform, {
        reviewIds: input.ids,
        status: input.status,
        actor: auditActorOf(rpc.ctx.actor),
        now: rpc.now,
        requestId: rpc.requestId,
      }),
      200,
    )
  })
  .post("/reply", reply.guard, reply.input, async (c) => {
    const rpc = c.var.rpc
    const input = c.req.valid("json")
    await assertReviewAccess(rpc, contract.admin.reviews.reply, input.id)
    return c.json(
      await replyToReview(rpc.platform, {
        reviewId: input.id,
        body: input.body,
        actor: auditActorOf(rpc.ctx.actor),
        now: rpc.now,
        requestId: rpc.requestId,
      }),
      200,
    )
  })
