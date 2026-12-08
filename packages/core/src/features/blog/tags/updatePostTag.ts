import { postTags, postTagTranslations, slugHistory } from "@openmers/db"
import { and, eq, isNull, type SQL, sql } from "drizzle-orm"
import {
  type AtomicStatement,
  affected,
  guardedInsertStatement,
  sqlStatement,
} from "../../../platform"
import { auditStatement } from "../../audit"
import { purgeBlog } from "../statements"
import { auditActorOf, type PostAdminCtx, PostError } from "../types"
import { resolveUpdateSlug } from "./slug"
import {
  mapTagWriteError,
  normalizeTranslations,
  tagIdByPublicId,
  tagVersionGuard,
} from "./statements"
import type { UpdatePostTagInput } from "./types"

function historyUpsert(
  publicId: string,
  lang: string,
  slug: string,
  now: number,
  guard: SQL,
): AtomicStatement {
  return sqlStatement(sql`INSERT INTO ${slugHistory} (entity_type, entity_id, lang, slug, created_at)
    SELECT 'post_tag', (SELECT ${postTags.id} FROM ${postTags} WHERE ${postTags.publicId} = ${publicId}),
      ${lang}, ${slug}, ${now}
    WHERE ${guard}
    ON CONFLICT (entity_type, lang, slug) DO UPDATE SET created_at = excluded.created_at`)
}

function historyDelete(publicId: string, lang: string, slug: string, guard: SQL): AtomicStatement {
  return sqlStatement(sql`DELETE FROM ${slugHistory}
    WHERE entity_type = 'post_tag'
      AND entity_id = (SELECT ${postTags.id} FROM ${postTags} WHERE ${postTags.publicId} = ${publicId})
      AND lang = ${lang} AND slug = ${slug}
      AND ${guard}`)
}

/** Versioned tag update; old slugs move to `slug_history` under entity type `post_tag`. */
export async function updatePostTag(
  ctx: PostAdminCtx,
  input: UpdatePostTagInput,
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  const next = input.version + 1
  const guard = tagVersionGuard(input.publicId, input.version)
  const row = (
    await p.db
      .select()
      .from(postTags)
      .where(and(eq(postTags.publicId, input.publicId), isNull(postTags.deletedAt)))
      .limit(1)
  )[0]
  if (!row) throw new PostError("NOT_FOUND", "tag not found")

  const translations = normalizeTranslations(input.translations)
  const stored = await p.db
    .select({ lang: postTagTranslations.lang, slug: postTagTranslations.slug })
    .from(postTagTranslations)
    .where(eq(postTagTranslations.tagId, row.id))
  const storedSlugs = new Map(stored.map((entry) => [entry.lang, entry.slug]))
  const resolved = await Promise.all(
    translations.map(async (translation) => ({
      ...translation,
      slug: await resolveUpdateSlug(
        p.db,
        translation.lang,
        translation.name,
        translation.slug,
        storedSlugs.get(translation.lang),
        row.id,
      ),
    })),
  )

  const stmts: AtomicStatement[] = [
    p.db
      .delete(postTagTranslations)
      .where(sql`${postTagTranslations.tagId} = ${tagIdByPublicId(input.publicId)} AND ${guard}`)
      .toSQL(),
    ...resolved.map((translation) =>
      guardedInsertStatement(
        postTagTranslations,
        {
          tagId: tagIdByPublicId(input.publicId),
          lang: translation.lang,
          name: translation.name,
          slug: translation.slug,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        },
        guard,
      ),
    ),
  ]
  for (const translation of resolved) {
    const oldSlug = storedSlugs.get(translation.lang)
    if (oldSlug === undefined || oldSlug === translation.slug) continue
    stmts.push(historyUpsert(input.publicId, translation.lang, oldSlug, ctx.now, guard))
    stmts.push(historyDelete(input.publicId, translation.lang, translation.slug, guard))
  }

  stmts.push(
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "pages:write",
        entityType: "post_tag",
        entityPublicId: input.publicId,
        channelId: ctx.channel.id,
        after: { publicId: input.publicId, version: next },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    p.db
      .update(postTags)
      .set({ version: sql`${postTags.version} + 1`, updatedAt: ctx.now })
      .where(
        and(
          eq(postTags.publicId, input.publicId),
          eq(postTags.version, input.version),
          isNull(postTags.deletedAt),
        ),
      )
      .toSQL(),
  )

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      throw new PostError("CONFLICT", "tag was changed by another request")
    }
  } catch (error) {
    if (error instanceof PostError) throw error
    mapTagWriteError(error)
  }
  await purgeBlog(p)
  return { publicId: input.publicId, version: next }
}
