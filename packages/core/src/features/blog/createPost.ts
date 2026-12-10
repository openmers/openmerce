import { posts, postTranslations } from "@openmers/db"
import { sql } from "drizzle-orm"
import { type AtomicStatement, guardedInsertStatement } from "../../platform"
import { auditStatement } from "../audit"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../ids"
import { resolveCreateSlug } from "./slug"
import {
  mapPostWriteError,
  newPostChannelStatement,
  normalizeTranslations,
  postIdByPublicId,
  purgeBlog,
  resolveCoverMediaId,
  resolvePublishedAt,
} from "./statements"
import { auditActorOf, type CreatePostInput, type PostAdminCtx, type PostStatus } from "./types"

/**
 * Post + translations + channel links + audit in one `atomic()`. A new record joins the caller's
 * channel and the default channel.
 */
export async function createPost(
  ctx: PostAdminCtx,
  input: CreatePostInput,
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  const translations = normalizeTranslations(input.translations)
  const status: PostStatus = input.status ?? "draft"
  const publishedAt = resolvePublishedAt(status, null, input.publishedAt, ctx.now)
  const coverMediaId = input.coverMediaId
    ? await resolveCoverMediaId(p.db, ctx.channel.id, input.coverMediaId)
    : null

  const resolved = await Promise.all(
    translations.map(async (translation) => ({
      ...translation,
      slug: await resolveCreateSlug(p.db, translation.lang, translation.title, translation.slug),
    })),
  )

  const build = (publicId: string): AtomicStatement[] => {
    const postId = postIdByPublicId(publicId)
    return [
      p.db
        .insert(posts)
        .values({
          publicId,
          status,
          publishedAt,
          authorName: input.authorName ?? null,
          robots: input.robots ?? null,
          coverMediaId,
          version: 0,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        })
        .toSQL(),
      ...resolved.map((translation) =>
        guardedInsertStatement(
          postTranslations,
          {
            postId,
            lang: translation.lang,
            title: translation.title,
            slug: translation.slug,
            excerpt: translation.excerpt ?? null,
            bodyMd: translation.bodyMd ?? "",
            seoTitle: translation.seoTitle ?? null,
            seoDescription: translation.seoDescription ?? null,
            createdAt: ctx.now,
            updatedAt: ctx.now,
          },
          sql`1 = 1`,
        ),
      ),
      newPostChannelStatement(publicId, ctx.channel.id, ctx.now),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "pages:write",
          entityType: "post",
          entityPublicId: publicId,
          channelId: ctx.channel.id,
          after: { publicId, status, langs: resolved.map((translation) => translation.lang) },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
    ]
  }

  try {
    let publicId = input.publicId
    if (publicId) {
      await p.atomic(build(publicId))
    } else {
      publicId = await insertWithPublicId(p, build, { prefix: PUBLIC_ID_PREFIXES.posts })
    }
    await purgeBlog(p)
    return { publicId, version: 0 }
  } catch (error) {
    mapPostWriteError(error)
  }
}
