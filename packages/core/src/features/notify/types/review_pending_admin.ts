// `review_pending_admin` notification (SIRA 227): moderators learn that a storefront review is
// waiting for approval. The review body is plain text and is escaped by the template engine when the
// HTML part renders; the e-mail is English-only for now.
import { z } from "zod"
import type { NotificationTypeDefinition } from "./registry"

export const reviewPendingAdminDataSchema = z.object({
  productName: z.string(),
  rating: z.string(),
  author: z.string(),
  excerpt: z.string(),
  link: z.string(),
})

export type ReviewPendingAdminData = z.infer<typeof reviewPendingAdminDataSchema>

export type ReviewPendingAdminSource = {
  productName: string
  rating: number
  author: string
  excerpt: string
  link: string
}

export function buildReviewPendingAdminData(
  source: ReviewPendingAdminSource,
): ReviewPendingAdminData {
  return {
    productName: source.productName,
    rating: `${source.rating}/5`,
    author: source.author,
    excerpt: source.excerpt,
    link: source.link,
  }
}

const en = {
  subject: "New review awaiting moderation",
  html:
    "<p>A new review for <strong>{{ productName }}</strong> is awaiting moderation.</p>" +
    "<p>Rating: {{ rating }}<br>Author: {{ author }}</p>" +
    "<p>{{ excerpt }}</p>" +
    '<p><a href="{{ link }}">Open the review queue</a></p>',
  text:
    "A new review for {{ productName }} is awaiting moderation.\n\n" +
    "Rating: {{ rating }}\nAuthor: {{ author }}\n\n" +
    "{{ excerpt }}\n\n" +
    "Open the review queue: {{ link }}\n",
}

/** Data used by admin previews and test sends; satisfies `reviewPendingAdminDataSchema`. */
export const reviewPendingAdminSample: ReviewPendingAdminData = {
  productName: "Linen shirt",
  rating: "4/5",
  author: "Ada L.",
  excerpt: "Lovely fabric and a true-to-size fit.",
  link: "https://example.com/admin/reviews",
}

export const reviewPendingAdminType = {
  code: "review_pending_admin",
  channels: ["email"] as const,
  dataSchema: reviewPendingAdminDataSchema,
  // SIRA 227: the admin e-mail is English, so both language slots use the English templates.
  defaultTemplates: { en, tr: en },
  sample: reviewPendingAdminSample,
} satisfies NotificationTypeDefinition
