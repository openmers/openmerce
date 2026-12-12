import { pages, pageTranslations } from "@openmers/db"
import { and, eq, isNull, sql } from "drizzle-orm"
import { type AtomicStatement, guardedInsertStatement } from "../../platform"
import { auditStatement } from "../audit"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../ids"
import { generateSlug } from "./slug"
import { mapPageWriteError, pageIdByPublicId, purgePages } from "./statements"
import { auditActorOf, type PageAdminCtx, PageError } from "./types"

const MAX_TITLE = 300

/**
 * Draft copy of a page in one `atomic()`: robots and every translation, each title gets " (copy)"
 * and a free slug. No channel links, so it is visible nowhere until assigned.
 */
export async function duplicatePage(
  ctx: PageAdminCtx,
  input: { publicId: string },
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  const source = (
    await p.db
      .select()
      .from(pages)
      .where(and(eq(pages.publicId, input.publicId), isNull(pages.deletedAt)))
      .limit(1)
  )[0]
  if (!source) throw new PageError("NOT_FOUND", "page not found")

  const sourceTranslations = await p.db
    .select()
    .from(pageTranslations)
    .where(eq(pageTranslations.pageId, source.id))
  const translations = await Promise.all(
    sourceTranslations.map(async (row) => {
      const title = `${row.title.slice(0, MAX_TITLE - 7)} (copy)`
      return { ...row, title, slug: await generateSlug(p.db, row.lang, title) }
    }),
  )

  const build = (publicId: string): AtomicStatement[] => {
    const pageId = pageIdByPublicId(publicId)
    return [
      p.db
        .insert(pages)
        .values({
          publicId,
          status: "draft",
          robots: source.robots,
          version: 0,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        })
        .toSQL(),
      ...translations.map((row) =>
        guardedInsertStatement(
          pageTranslations,
          {
            pageId,
            lang: row.lang,
            title: row.title,
            slug: row.slug,
            bodyMd: row.bodyMd,
            seoTitle: row.seoTitle,
            seoDescription: row.seoDescription,
            createdAt: ctx.now,
            updatedAt: ctx.now,
          },
          sql`1 = 1`,
        ),
      ),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "pages:write",
          entityType: "page",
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
    const publicId = await insertWithPublicId(p, build, { prefix: PUBLIC_ID_PREFIXES.pages })
    await purgePages(p)
    return { publicId, version: 0 }
  } catch (error) {
    mapPageWriteError(error)
  }
}
