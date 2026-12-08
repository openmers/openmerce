import { pages, pageTranslations, slugHistory } from "@openmers/db"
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
  mapPageWriteError,
  normalizeTranslations,
  pageIdByPublicId,
  pageVersionGuard,
  purgePages,
} from "./statements"
import {
  auditActorOf,
  type PageAdminCtx,
  PageError,
  type PageTranslationInput,
  type UpdatePageInput,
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
    SELECT 'page', (SELECT ${pages.id} FROM ${pages} WHERE ${pages.publicId} = ${publicId}),
      ${lang}, ${slug}, ${now}
    WHERE ${guard}
    ON CONFLICT (entity_type, lang, slug) DO UPDATE SET created_at = excluded.created_at`)
}

/** A slug that is current again is not a redirect source: drop this page's row for it. */
function historyDelete(publicId: string, lang: string, slug: string, guard: SQL): AtomicStatement {
  return sqlStatement(sql`DELETE FROM ${slugHistory}
    WHERE entity_type = 'page'
      AND entity_id = (SELECT ${pages.id} FROM ${pages} WHERE ${pages.publicId} = ${publicId})
      AND lang = ${lang} AND slug = ${slug}
      AND ${guard}`)
}

/**
 * Versioned update, mirroring collections: translation/audit writes carry the old-version guard and
 * the version-bumping `UPDATE` is last.
 */
export async function updatePage(
  ctx: PageAdminCtx,
  input: UpdatePageInput,
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  const next = input.version + 1
  const guard = pageVersionGuard(input.publicId, input.version)
  const row = (
    await p.db
      .select()
      .from(pages)
      .where(and(eq(pages.publicId, input.publicId), isNull(pages.deletedAt)))
      .limit(1)
  )[0]
  if (!row) throw new PageError("NOT_FOUND", "page not found")

  const patch: Partial<typeof pages.$inferInsert> = {}
  if (input.patch.status !== undefined) patch.status = input.patch.status
  if (input.patch.robots !== undefined) patch.robots = input.patch.robots
  const translations =
    input.translations !== undefined ? normalizeTranslations(input.translations) : null

  const stmts: AtomicStatement[] = []
  let resolved: Array<PageTranslationInput & { slug: string }> | undefined
  let storedSlugs: Map<string, string> | undefined
  if (translations) {
    const stored = await p.db
      .select({ lang: pageTranslations.lang, slug: pageTranslations.slug })
      .from(pageTranslations)
      .where(eq(pageTranslations.pageId, row.id))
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
        .delete(pageTranslations)
        .where(sql`${pageTranslations.pageId} = ${pageIdByPublicId(input.publicId)} AND ${guard}`)
        .toSQL(),
      ...resolved.map((translation) =>
        guardedInsertStatement(
          pageTranslations,
          {
            pageId: pageIdByPublicId(input.publicId),
            lang: translation.lang,
            title: translation.title,
            slug: translation.slug,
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
        entityType: "page",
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
      .update(pages)
      .set({ ...patch, version: sql`${pages.version} + 1`, updatedAt: ctx.now })
      .where(
        and(
          eq(pages.publicId, input.publicId),
          eq(pages.version, input.version),
          isNull(pages.deletedAt),
        ),
      )
      .toSQL(),
  )

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      throw new PageError("CONFLICT", "page was changed by another request")
    }
  } catch (error) {
    if (error instanceof PageError) throw error
    mapPageWriteError(error)
  }
  await purgePages(p)
  return { publicId: input.publicId, version: next }
}
