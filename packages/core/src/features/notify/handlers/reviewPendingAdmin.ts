// `review.pending` fan-out (SIRA 227): every active admin who may moderate reviews in the review's
// channel gets one `notify` row. The event carries only the review id and channel; the review is read
// back here so an auto-approved (or otherwise moderated) review sends nothing.
import {
  adminRoleAssignments,
  adminUsers,
  channelDomains,
  products,
  productTranslations,
  reviews,
  rolePermissions,
  roles,
} from "@openmers/db"
import { and, eq, isNull, or, sql } from "drizzle-orm"
import type { JobHandler } from "../../../jobs/types"
import type { Platform } from "../../../platform"
import { SUPER_ADMIN_ROLE } from "../../auth"
import { buildReviewPendingAdminData } from "../types"
import { buildNotifyStatements } from "./shared"

const REVIEWS_MODERATE = "reviews:moderate"
const EXCERPT_MAX = 200

/** Plain text, collapsed whitespace, at most `EXCERPT_MAX` characters (the template escapes HTML). */
function excerpt(body: string): string {
  const text = body
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  return text.length > EXCERPT_MAX ? `${text.slice(0, EXCERPT_MAX - 3)}...` : text
}

/** Active admins whose role grants `reviews:moderate` (or SuperAdmin) and covers this channel. */
async function moderatorEmails(p: Pick<Platform, "db">, channelId: number): Promise<string[]> {
  const rows = await p.db
    .selectDistinct({ email: adminUsers.email })
    .from(adminUsers)
    .innerJoin(adminRoleAssignments, eq(adminRoleAssignments.adminUserId, adminUsers.id))
    .innerJoin(roles, eq(roles.id, adminRoleAssignments.roleId))
    .leftJoin(
      rolePermissions,
      and(eq(rolePermissions.roleId, roles.id), eq(rolePermissions.permission, REVIEWS_MODERATE)),
    )
    .where(
      and(
        eq(adminUsers.status, "active"),
        or(isNull(adminRoleAssignments.channelId), eq(adminRoleAssignments.channelId, channelId)),
        or(eq(roles.code, SUPER_ADMIN_ROLE), eq(rolePermissions.permission, REVIEWS_MODERATE)),
      ),
    )
  return rows.map((row) => row.email.trim()).filter((email) => email.length > 0)
}

/** Admin SPA is served under `/admin`; use the channel's primary domain when it has one. */
async function reviewsLink(p: Pick<Platform, "db">, channelId: number): Promise<string> {
  const [primary] = await p.db
    .select({ domain: channelDomains.domain })
    .from(channelDomains)
    .where(and(eq(channelDomains.channelId, channelId), eq(channelDomains.isPrimary, true)))
    .limit(1)
  return primary ? `https://${primary.domain}/admin/reviews` : "/admin/reviews"
}

export const reviewPendingAdminHandler: JobHandler = async (job, ctx) => {
  const reviewPublicId = job.payload.review
  const channelId = job.payload.channel
  if (typeof reviewPublicId !== "string" || reviewPublicId.length === 0) return
  if (typeof channelId !== "number" || !Number.isInteger(channelId)) return
  const p = ctx.platform

  const [review] = await p.db
    .select({
      productId: reviews.productId,
      productPublicId: products.publicId,
      status: reviews.status,
      rating: reviews.rating,
      body: reviews.body,
      displayName: reviews.displayName,
      locale: reviews.locale,
    })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .where(eq(reviews.publicId, reviewPublicId))
    .limit(1)
  // Auto-approved (or moderated before the job ran) reviews never e-mail admins.
  if (review?.status !== "pending") return

  const [translation] = await p.db
    .select({ name: productTranslations.name })
    .from(productTranslations)
    .where(
      and(
        eq(productTranslations.productId, review.productId),
        or(isNull(productTranslations.channelId), eq(productTranslations.channelId, channelId)),
      ),
    )
    // Channel-specific before global, then the review's language first.
    .orderBy(
      sql`${productTranslations.channelId} IS NULL`,
      sql`${productTranslations.lang} = ${review.locale} DESC`,
    )
    .limit(1)

  const emails = await moderatorEmails(p, channelId)
  if (emails.length === 0) return

  const data = buildReviewPendingAdminData({
    productName: translation?.name ?? review.productPublicId,
    rating: review.rating,
    author: review.displayName,
    excerpt: excerpt(review.body),
    link: await reviewsLink(p, channelId),
  })

  const statements = (
    await Promise.all(
      emails.map((recipient) =>
        buildNotifyStatements(p, {
          now: ctx.now,
          sourcePublicId: job.publicId,
          type: "review_pending_admin",
          salesChannelId: channelId,
          lang: "en",
          recipient,
          data,
        }),
      ),
    )
  ).flat()
  if (statements.length > 0) await p.atomic(statements)
}
