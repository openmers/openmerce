import { toReplyModel } from "./reviewReply"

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
  reply: { body: string; dateText: string } | null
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
  reply?: { body: string; repliedAt: number } | null
}

export function toItem(review: ApiReview, lang: string): ReviewItemModel {
  const { createdAt, reply, ...rest } = review
  return {
    ...rest,
    dateText: formatReviewDate(createdAt, lang),
    reply: toReplyModel(reply, (ms) => formatReviewDate(ms, lang)),
  }
}
