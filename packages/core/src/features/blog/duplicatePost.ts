import { posts, postTagLinks, postTranslations } from "@openmers/db"
import { and, eq, isNull, sql } from "drizzle-orm"
import { type AtomicStatement, guardedInsertStatement } from "../../platform"
import { auditStatement } from "../audit"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../ids"
import { generateSlug } from "./slug"
import { mapPostWriteError, postIdByPublicId, purgeBlog } from "./statements"
import { auditActorOf, type PostAdminCtx, PostError } from "./types"

const MAX_TITLE = 300

/**
 * Draft, never-published copy of a post in one `atomic()`: author, cover, robots, tags and every
 * translation, each title gets " (copy)" and a free slug. No channel links, so it is visible nowhere
 * until assigned.
 */
export async function duplicatePost(
  ctx: PostAdminCtx,
  input: { publicId: string },
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  const source = (
    await p.db
      .select()
      .from(posts)
      .where(and(eq(posts.publicId, input.publicId), isNull(posts.deletedAt)))
      .limit(1)
  )[0]
  if (!source) throw new PostError("NOT_FOUND", "post not found")

  const [sourceTranslations, tags] = await Promise.all([
    p.db.select().from(postTranslations).where(eq(postTranslations.postId, source.id)),
    p.db
      .select({ tagId: postTagLinks.tagId })
      .from(postTagLinks)
      .where(eq(postTagLinks.postId, source.id)),
  ])
  const translations = await Promise.all(
    sourceTranslations.map(async (row) => {
      const title = `${row.title.slice(0, MAX_TITLE - 7)} (copy)`
      return { ...row, title, slug: await generateSlug(p.db, row.lang, title) }
    }),
  )

  const build = (publicId: string): AtomicStatement[] => {
    const postId = postIdByPublicId(publicId)
    return [
      p.db
        .insert(posts)
        .values({
          publicId,
          status: "draft",
          publishedAt: null,
          authorName: source.authorName,
          coverMediaId: source.coverMediaId,
          robots: source.robots,
          version: 0,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        })
        .toSQL(),
      ...translations.map((row) =>
        guardedInsertStatement(
          postTranslations,
          {
            postId,
            lang: row.lang,
            title: row.title,
            slug: row.slug,
            excerpt: row.excerpt,
            bodyMd: row.bodyMd,
            seoTitle: row.seoTitle,
            seoDescription: row.seoDescription,
            createdAt: ctx.now,
            updatedAt: ctx.now,
          },
          sql`1 = 1`,
        ),
      ),
      ...tags.map((row) =>
        guardedInsertStatement(
          postTagLinks,
          { postId, tagId: row.tagId, createdAt: ctx.now },
          sql`1 = 1`,
        ),
      ),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "pages:write",
          entityType: "post",
          entityPublicId: publicId,
          channelId: ctx.channel.id,
          after: {
            publicId,
            status: "draft",
            duplicatedFrom: source.publicId,
            langs: translations.map((row) => row.lang),
          },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
    ]
  }

  try {
    const publicId = await insertWithPublicId(p, build, { prefix: PUBLIC_ID_PREFIXES.posts })
    await purgeBlog(p)
    return { publicId, version: 0 }
  } catch (error) {
    mapPostWriteError(error)
  }
}
