import { RpcError } from "@openmers/contract/client"
import { accountPath } from "./accountRoutes"
import { createShopApi, getChannelInfo, type ShopClient } from "./api"
import { buildPath, parsePath } from "./routes"
import { copyResponseCookies, type VisitorContext, visitorFrom } from "./visitor"

// JS-free product reviews (09-built-in-apps/04-urun-yorumlari): approved reviews are public and the
// form writes one pending review for a signed-in customer. Both reads and the form are plain
// requests; the middleware enforces the same origin check as the other forms.

const DISABLED = "APP_DISABLED"
const UNAUTHENTICATED = "UNAUTHENTICATED"
const ALREADY_REVIEWED = "ALREADY_REVIEWED"
const CONFLICT = "CONFLICT"
const INVALID_INPUT = "INVALID_INPUT"
const BAD_REQUEST = "BAD_REQUEST"
const RATE_LIMITED = "RATE_LIMITED"

/** Approved reviews fetched per page; "load more" appends at most this many pages behind a cursor. */
export const REVIEW_PAGE_SIZE = 10
const MAX_LOAD_PAGES = 5
const MAX_CURSOR_LENGTH = 512
const MAX_TITLE = 150
const MAX_BODY = 5000

function isCode(error: unknown, code: string): boolean {
  return error instanceof RpcError && error.code === code
}

/** The `?reviews=` cursor is only a bounded opaque id; anything else is ignored. */
export function parseReviewCursor(raw: string | null | undefined): string | undefined {
  const cursor = raw?.trim() ?? ""
  return cursor.length > 0 && cursor.length <= MAX_CURSOR_LENGTH ? cursor : undefined
}

/** Dates render in the page language, always in UTC (server-side rendering has no visitor zone). */
export function formatReviewDate(ms: number, lang: string): string {
  try {
    return new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeZone: "UTC" }).format(ms)
  } catch {
    return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(ms)
  }
}

export type ReviewItemModel = {
  id: string
  rating: number
  title: string | null
  body: string
  displayName: string
  verifiedPurchase: boolean
  dateText: string
}

export type ReviewsModel = {
  count: number
  average: number | null
  items: ReviewItemModel[]
  nextCursor: string | null
  signedIn: boolean
  notice: string | null
}

type ApiReview = {
  id: string
  rating: number
  title: string | null
  body: string
  displayName: string
  verifiedPurchase: boolean
  createdAt: number
}

function toItem(review: ApiReview, lang: string): ReviewItemModel {
  const { createdAt, ...rest } = review
  return { ...rest, dateText: formatReviewDate(createdAt, lang) }
}

async function isSignedIn(api: ShopClient): Promise<boolean> {
  try {
    await api.account.me()
    return true
  } catch (error) {
    if (isCode(error, UNAUTHENTICATED)) return false
    throw error
  }
}

/**
 * Reads approved reviews and the rating summary; `null` when the app is off so nothing renders.
 * Starting from the newest page, it follows the cursor chain until the requested page so a
 * "load more" link appends to what is already shown.
 */
export async function loadProductReviews(
  api: ShopClient,
  productId: string | null | undefined,
  cursor: string | undefined,
  lang: string,
): Promise<ReviewsModel | null> {
  if (!productId) return null
  const signedInPromise = isSignedIn(api)
  const pages: Awaited<ReturnType<ShopClient["reviews"]["list"]>>[] = []
  try {
    let next: string | undefined
    let guard = 0
    for (;;) {
      const page = await api.reviews.list({
        productId,
        ...(next ? { cursor: next } : {}),
        limit: REVIEW_PAGE_SIZE,
      })
      pages.push(page)
      // Stop after the page that starts at the requested cursor, or after the first page when none.
      if (next === cursor || !page.nextCursor) break
      next = page.nextCursor
      guard += 1
      if (guard >= MAX_LOAD_PAGES) break
    }
  } catch (error) {
    await signedInPromise.catch(() => false)
    if (isCode(error, DISABLED)) return null
    throw error
  }
  const first = pages[0]
  const signedIn = await signedInPromise
  return {
    count: first?.summary.count ?? 0,
    average: first?.summary.average ?? null,
    items: pages.flatMap((page) => page.items).map((review) => toItem(review, lang)),
    nextCursor: pages.at(-1)?.nextCursor ?? null,
    signedIn,
    notice: null,
  }
}

const NOTICES: Record<string, string> = {
  pending: "Thanks, your review is pending approval.",
  conflict: "You have already reviewed this product.",
  invalid: "Please add a rating and review text.",
  rate: "Too many reviews for now, please try again later.",
  failed: "We could not submit your review. Please try again.",
}

/** Only redirect codes travel in the URL, so a crafted link can never write the notice text. */
export function reviewNotice(searchParams: URLSearchParams): string | null {
  return NOTICES[searchParams.get("review") ?? ""] ?? null
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === "string" ? value.trim() : ""
}

type ReviewForm = { productId: string; rating: number; title: string; body: string }
type ParsedReview = ReviewForm | { invalid: true } | null

function reviewForm(formData: FormData): ParsedReview {
  // Any other action belongs to another form (favourites); let that handler own the request.
  if (field(formData, "action") !== "review") return null
  const productId = field(formData, "productId")
  if (!productId) return { invalid: true }
  const ratingText = field(formData, "rating")
  const rating = /^[1-5]$/.test(ratingText) ? Number(ratingText) : Number.NaN
  const title = field(formData, "title")
  const body = field(formData, "body")
  if (
    !Number.isInteger(rating) ||
    body.length === 0 ||
    body.length > MAX_BODY ||
    title.length > MAX_TITLE
  ) {
    return { invalid: true }
  }
  return { productId, rating, title, body }
}

export type ReviewActionContext = { productPath: string; signInPath: string }

/** Runs one review submission and returns the redirect target. */
export async function runReviewAction(
  formData: FormData,
  api: ShopClient,
  context: ReviewActionContext,
): Promise<string> {
  const form = reviewForm(formData)
  if (!form) return context.productPath
  if ("invalid" in form) return `${context.productPath}?review=invalid`
  try {
    await api.reviews.create({
      productId: form.productId,
      rating: form.rating,
      title: form.title || null,
      body: form.body,
      displayName: null,
    })
    return `${context.productPath}?review=pending`
  } catch (error) {
    if (isCode(error, UNAUTHENTICATED)) return context.signInPath
    if (isCode(error, ALREADY_REVIEWED) || isCode(error, CONFLICT)) {
      return `${context.productPath}?review=conflict`
    }
    if (isCode(error, INVALID_INPUT) || isCode(error, BAD_REQUEST)) {
      return `${context.productPath}?review=invalid`
    }
    if (isCode(error, RATE_LIMITED)) return `${context.productPath}?review=rate`
    if (isCode(error, DISABLED)) return context.productPath
    return `${context.productPath}?review=failed`
  }
}

export type ProductPostContext = VisitorContext & {
  request: { method: string; headers: Headers; formData: () => Promise<FormData> }
  url: URL
}

/**
 * Intercepts a POST to a product page, runs the review action and redirects back with 303.
 * `formData` is the already-read body; the route shares one read with the favourites handler.
 * Returns `null` for every other request (and for a non-review action) so the other handler runs.
 */
export async function handleReviewPost(
  context: ProductPostContext,
  formData?: FormData,
): Promise<Response | null> {
  if (context.request.method !== "POST") return null
  const info = await getChannelInfo()
  const parsed = parsePath(context.url.pathname, {
    defaultLang: info.defaultLang,
    langs: info.langs,
  })
  if (!parsed || "redirect" in parsed || parsed.section !== "products" || !parsed.slug) return null

  const data = formData ?? (await context.request.formData())
  if (field(data, "action") !== "review") return null

  const visitor = visitorFrom(context)
  const api = createShopApi(parsed.lang, visitor)
  const productPath = buildPath(
    { lang: parsed.lang, section: "products", slug: parsed.slug },
    info.defaultLang,
  )
  const location = await runReviewAction(data, api, {
    productPath,
    signInPath: accountPath(parsed.lang, info.defaultLang, "signIn"),
  })
  const headers = new Headers({ location, "cache-control": "no-store" })
  copyResponseCookies(visitor, headers)
  return new Response(null, { status: 303, headers })
}
