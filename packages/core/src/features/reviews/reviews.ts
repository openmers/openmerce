import {
  customers,
  orderLines,
  orders,
  productChannels,
  products,
  productVariants,
  reviews,
} from "@openmers/db"
import { and, desc, eq, isNull } from "drizzle-orm"
import { DomainError, registerDomainStatus } from "../../errors"
import type { AtomicStatement, Db, Platform } from "../../platform"
import { insertWithPublicId, isPublicIdCollision, PUBLIC_ID_PREFIXES } from "../ids"
import { enqueueStatement } from "../outbox"
import { getReviewsSettings } from "./settings"

/**
 * Field limits (09-built-in-apps/04-urun-yorumlari §1); title and name caps are our own defaults, and
 * the store reply shares the review body cap.
 */
export const REVIEW_LIMITS = {
  body: 5000,
  reply: 5000,
  title: 150,
  displayName: 50,
  locale: 35,
  page: 50,
}

export type ReviewErrorCode =
  | "APP_DISABLED"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "ALREADY_REVIEWED"
  | "CONFLICT"

const REVIEW_STATUS = {
  APP_DISABLED: 404,
  NOT_FOUND: 404,
  INVALID_INPUT: 400,
  ALREADY_REVIEWED: 409,
  CONFLICT: 409,
} as const satisfies Record<ReviewErrorCode, number>
registerDomainStatus(REVIEW_STATUS)

export class ReviewError extends DomainError<ReviewErrorCode> {
  constructor(
    readonly code: ReviewErrorCode,
    message: string,
  ) {
    super(message, REVIEW_STATUS[code])
  }
}

/** A disabled app reads as missing, like any other unknown endpoint. */
export async function assertReviewsEnabled(db: Db): Promise<void> {
  if (!(await getReviewsSettings(db)).enabled) {
    throw new ReviewError("APP_DISABLED", "reviews are not enabled")
  }
}

/** Internal id of a live product sold in the channel, or `NOT_FOUND`. */
export async function liveProductId(
  db: Db,
  channelId: number,
  productPublicId: string,
): Promise<number> {
  const [product] = await db
    .select({ id: products.id })
    .from(products)
    .innerJoin(
      productChannels,
      and(eq(productChannels.productId, products.id), eq(productChannels.channelId, channelId)),
    )
    .where(
      and(
        eq(products.publicId, productPublicId),
        eq(products.status, "active"),
        isNull(products.deletedAt),
      ),
    )
    .limit(1)
  if (!product) throw new ReviewError("NOT_FOUND", "product not found")
  return product.id
}

/**
 * Plain text only (§2 "HTML is stripped"); the storefront still escapes on output. Strips until
 * stable so nested pieces like `<<b>script>` cannot reassemble a tag, then drops an unterminated
 * tag opener (`<img onerror=...`). Only `<` followed by a letter, `!`, `/` or `?` starts a tag (as
 * in HTML), so text like "5 < 6 and 7 > 3" stays.
 */
export function plain(value: string): string {
  let out = value
  for (let prev = ""; prev !== out; ) {
    prev = out
    out = out.replace(/<[a-z!/?][^>]*>/gi, "")
  }
  return out.replace(/<[a-z!/?][\s\S]*$/i, "").trim()
}

function text(value: string | null | undefined, field: string, max: number): string | null {
  const v = value == null ? "" : plain(value)
  if (v.length > max) throw new ReviewError("INVALID_INPUT", `${field} is longer than ${max}`)
  return v || null
}

/** Default public name "First L." (§6); a customer without a first name shows as "Customer". */
function defaultDisplayName(firstName: string | null, lastName: string | null): string {
  const first = firstName?.trim()
  if (!first) return "Customer"
  const initial = lastName?.trim().charAt(0)
  return initial ? `${first} ${initial.toUpperCase()}.` : first
}

export type ReviewAuthor = { customerId: number; channelId: number }
export type CreateReviewInput = {
  productId: string
  rating: number
  title?: string | null
  body: string
  displayName?: string | null
  locale: string
}

/**
 * A signed-in customer reviews a live product once (§2). It starts `pending` and is public only after
 * approval; it is a verified purchase when one of the customer's delivered orders holds the product.
 */
export async function createReview(
  platform: Pick<Platform, "db" | "atomic">,
  author: ReviewAuthor,
  input: CreateReviewInput,
  now: number,
): Promise<{ id: string; status: "pending"; verifiedPurchase: boolean }> {
  const db = platform.db
  await assertReviewsEnabled(db)
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    throw new ReviewError("INVALID_INPUT", "rating must be a whole number from 1 to 5")
  }
  const body = text(input.body, "body", REVIEW_LIMITS.body)
  if (!body) throw new ReviewError("INVALID_INPUT", "body is required")
  const title = text(input.title, "title", REVIEW_LIMITS.title)
  const chosenName = text(input.displayName, "displayName", REVIEW_LIMITS.displayName)
  const locale = text(input.locale, "locale", REVIEW_LIMITS.locale)
  if (!locale) throw new ReviewError("INVALID_INPUT", "locale is required")

  const productId = await liveProductId(db, author.channelId, input.productId)
  const [[customer], [purchase]] = await Promise.all([
    db
      .select({ firstName: customers.firstName, lastName: customers.lastName })
      .from(customers)
      .where(and(eq(customers.id, author.customerId), eq(customers.state, "active")))
      .limit(1),
    db
      .select({ lineId: orderLines.id })
      .from(orderLines)
      .innerJoin(orders, eq(orders.id, orderLines.orderId))
      .innerJoin(productVariants, eq(productVariants.id, orderLines.variantId))
      .where(
        and(
          eq(orders.customerId, author.customerId),
          eq(orders.channelId, author.channelId),
          eq(orders.fulfillmentStatus, "delivered"),
          eq(productVariants.productId, productId),
        ),
      )
      .orderBy(desc(orders.placedAt), desc(orderLines.id))
      .limit(1),
  ])
  if (!customer) throw new ReviewError("NOT_FOUND", "customer not found")

  try {
    const id = await insertWithPublicId(
      platform,
      (publicId) => {
        const statements: AtomicStatement[] = [
          db
            .insert(reviews)
            .values({
              publicId,
              productId,
              customerId: author.customerId,
              orderLineId: purchase?.lineId ?? null,
              rating: input.rating,
              title,
              body,
              displayName: chosenName ?? defaultDisplayName(customer.firstName, customer.lastName),
              status: "pending",
              verifiedPurchase: !!purchase,
              locale,
              source: "storefront",
              createdAt: now,
              updatedAt: now,
            })
            .toSQL(),
        ]
        // SIRA 227: notify moderators in the same transaction; the handler skips non-pending reviews.
        statements.push(
          enqueueStatement(
            db,
            {
              kind: "event",
              event: "review.pending",
              payload: { review: publicId, channel: author.channelId },
            },
            now,
          ),
        )
        return statements
      },
      { prefix: PUBLIC_ID_PREFIXES.bia_reviews_reviews },
    )
    return { id, status: "pending", verifiedPurchase: !!purchase }
  } catch (error) {
    // The (customer, product) unique index is the authority for the one-review rule, also under races.
    if (!isPublicIdCollision(error) && /UNIQUE/i.test(String(error))) {
      throw new ReviewError("ALREADY_REVIEWED", "product already reviewed")
    }
    throw error
  }
}
