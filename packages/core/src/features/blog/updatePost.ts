import { posts, postTranslations, slugHistory } from "@openmers/db"
import { and, eq, isNull, type SQL, sql } from "drizzle-orm"
import {
  type AtomicStatement,
  affected,
  guardedInsertStatement,
  sqlStatement,
} from "../../platform"
import { auditStatement } from "../audit"
import { resolveUpdateSlug } from "./slug"
import {
  mapPostWriteError,
  normalizeTranslations,
  postIdByPublicId,
  postVersionGuard,
  purgeBlog,
  resolveCoverMediaId,
  resolvePublishedAt,
} from "./statements"
import {
  auditActorOf,
  type PostAdminCtx,
  PostError,
  type PostTranslationInput,
  type UpdatePostInput,
} from "./types"

/** Old slug superseded by a new one; re-recording refreshes its timestamp. */
function historyUpsert(
  publicId: string,
  lang: string,
  slug: string,
  now: number,
  guard: SQL,
): AtomicStatement {
  return sqlStatement(sql`INSERT INTO ${slugHistory} (entity_type, entity_id, lang, slug, created_at)
    SELECT 'post', (SELECT ${posts.id} FROM ${posts} WHERE ${posts.publicId} = ${publicId}),
      ${lang}, ${slug}, ${now}
    WHERE ${guard}
    ON CONFLICT (entity_type, lang, slug) DO UPDATE SET created_at = excluded.created_at`)
}

/** A slug that is current again is not a redirect source: drop this post's row for it. */
function historyDelete(publicId: string, lang: string, slug: string, guard: SQL): AtomicStatement {
  return sqlStatement(sql`DELETE FROM ${slugHistory}
    WHERE entity_type = 'post'
      AND entity_id = (SELECT ${posts.id} FROM ${posts} WHERE ${posts.publicId} = ${publicId})
      AND lang = ${lang} AND slug = ${slug}
      AND ${guard}`)
}

/** Versioned update; the version-bumping `UPDATE` is last and its row count is the conflict check. */
export async function updatePost(
  ctx: PostAdminCtx,
  input: UpdatePostInput,
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  const next = input.version + 1
  const guard = postVersionGuard(input.publicId, input.version)
  const row = (
    await p.db
      .select()
      .from(posts)
      .where(and(eq(posts.publicId, input.publicId), isNull(posts.deletedAt)))
      .limit(1)
  )[0]
  if (!row) throw new PostError("NOT_FOUND", "post not found")

  const patch: Partial<typeof posts.$inferInsert> = {}
  if (input.patch.status !== undefined) patch.status = input.patch.status
  if (input.patch.authorName !== undefined) patch.authorName = input.patch.authorName
  if (input.patch.robots !== undefined) patch.robots = input.patch.robots
  if (input.patch.coverMediaId !== undefined) {
    patch.coverMediaId =
      input.patch.coverMediaId === null
        ? null
        : await resolveCoverMediaId(p.db, ctx.channel.id, input.patch.coverMediaId)
  }
  const status = input.patch.status ?? row.status
  patch.publishedAt = resolvePublishedAt(status, row.publishedAt, input.patch.publishedAt, ctx.now)

  const translations =
    input.translations !== undefined ? normalizeTranslations(input.translations) : null

  const stmts: AtomicStatement[] = []
  let resolved: Array<PostTranslationInput & { slug: string }> | undefined
  let storedSlugs: Map<string, string> | undefined
  if (translations) {
    const stored = await p.db
      .select({ lang: postTranslations.lang, slug: postTranslations.slug })
      .from(postTranslations)
      .where(eq(postTranslations.postId, row.id))
    storedSlugs = new Map(stored.map((entry) => [entry.lang, entry.slug]))
    resolved = await Promise.all(
      translations.map(async (translation) => ({
        ...translation,
        slug: await resolveUpdateSlug(
          p.db,
          translation.lang,
          translation.title,
          translation.slug,
          storedSlugs?.get(translation.lang),
          row.id,
        ),
      })),
    )
  }

  if (resolved) {
    stmts.push(
      p.db
        .delete(postTranslations)
        .where(sql`${postTranslations.postId} = ${postIdByPublicId(input.publicId)} AND ${guard}`)
        .toSQL(),
      ...resolved.map((translation) =>
        guardedInsertStatement(
          postTranslations,
          {
            postId: postIdByPublicId(input.publicId),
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
          guard,
        ),
      ),
    )
    for (const translation of resolved) {
      const oldSlug = storedSlugs?.get(translation.lang)
      if (oldSlug === undefined || oldSlug === translation.slug) continue
      stmts.push(historyUpsert(input.publicId, translation.lang, oldSlug, ctx.now, guard))
      stmts.push(historyDelete(input.publicId, translation.lang, translation.slug, guard))
    }
  }

  stmts.push(
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "pages:write",
        entityType: "post",
        entityPublicId: input.publicId,
        channelId: ctx.channel.id,
        after: {
          publicId: input.publicId,
          version: next,
          fields: Object.keys(patch),
          translations: translations !== null,
        },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    p.db
      .update(posts)
      .set({ ...patch, version: sql`${posts.version} + 1`, updatedAt: ctx.now })
      .where(
        and(
          eq(posts.publicId, input.publicId),
          eq(posts.version, input.version),
          isNull(posts.deletedAt),
        ),
      )
      .toSQL(),
  )

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      throw new PostError("CONFLICT", "post was changed by another request")
    }
  } catch (error) {
    if (error instanceof PostError) throw error
    mapPostWriteError(error)
  }
  await purgeBlog(p)
  return { publicId: input.publicId, version: next }
}
