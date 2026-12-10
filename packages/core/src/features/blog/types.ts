import type { Ctx } from "../../ctx"
import { DomainError, registerDomainStatus } from "../../errors"
import type { AuditActor } from "../audit"

/** Expected blog admin errors are typed, not values. */
export type PostErrorCode = "INVALID_INPUT" | "NOT_FOUND" | "CONFLICT"

const POST_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
} as const satisfies Record<PostErrorCode, number>
registerDomainStatus(POST_STATUS)

export class PostError extends DomainError<PostErrorCode> {
  constructor(
    readonly code: PostErrorCode,
    message: string,
  ) {
    super(message, POST_STATUS[code])
  }
}

export type PostStatus = "draft" | "published"

/** One language row; a missing slug is generated and a given one is normalized. */
export type PostTranslationInput = {
  lang: string
  title: string
  slug?: string
  excerpt?: string | null
  bodyMd?: string | null
  seoTitle?: string | null
  seoDescription?: string | null
}

export type PostTranslation = {
  lang: string
  title: string
  slug: string
  excerpt: string | null
  bodyMd: string
  seoTitle: string | null
  seoDescription: string | null
}

/** Resolved cover: the ready URL and an optional alt text for the storefront. */
export type PostCover = { url: string; alt?: string }

export type PostPatch = {
  status?: PostStatus
  /** Explicit publish date; omitted keeps the stored one and stamps `now` on first publish. */
  publishedAt?: number | null
  authorName?: string | null
  robots?: string | null
  /** Cover media `public_id`; `null` clears it and omitted keeps the stored cover. */
  coverMediaId?: string | null
}

export type CreatePostInput = {
  publicId?: string
  status?: PostStatus
  publishedAt?: number | null
  authorName?: string | null
  robots?: string | null
  /** Cover media `public_id`; `null` means no cover. */
  coverMediaId?: string | null
  translations: readonly PostTranslationInput[]
}

export type UpdatePostInput = {
  publicId: string
  version: number
  translations?: readonly PostTranslationInput[]
  patch: PostPatch
}

export type SetPostChannelsInput = {
  publicId: string
  /** Channel `public_id`s; an empty list means the post is visible nowhere. */
  channelIds: readonly string[]
}

export type SetPostTagsInput = {
  publicId: string
  /** Tag `public_id`s; an empty list clears the post's tags. */
  tagIds: readonly string[]
}

export type PostDetail = {
  publicId: string
  version: number
  status: PostStatus
  publishedAt: number | null
  authorName: string | null
  robots: string | null
  /** Cover media `public_id`, `null` when unset. */
  coverMediaId: string | null
  /** Ready URL of the cover; `null` when unset or the media row is gone. */
  cover: PostCover | null
  translations: PostTranslation[]
  channelIds: string[]
  tagIds: string[]
  createdAt: number
  updatedAt: number
}

export type PostListItem = {
  publicId: string
  version: number
  status: PostStatus
  title: string
  slug: string
  publishedAt: number | null
  channelIds: string[]
  tagIds: string[]
  createdAt: number
  updatedAt: number
}

/** The part of `Ctx` blog writes need; the audit actor is derived from it. */
export type PostAdminCtx = Pick<
  Ctx,
  "platform" | "channel" | "actor" | "now" | "requestId" | "lang"
>

/** `audit_log` actor types; anonymous/customer cannot write posts, recorded as system. */
export function auditActorOf(ctx: PostAdminCtx): AuditActor {
  const { actor } = ctx
  if (actor.type === "admin" || actor.type === "app" || actor.type === "apiKey") {
    return { type: actor.type, id: actor.id }
  }
  return { type: "system" }
}
