import { pages, pageTranslations } from "@openmers/db"
import { sql } from "drizzle-orm"
import { type AtomicStatement, guardedInsertStatement } from "../../platform"
import { auditStatement } from "../audit"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../ids"
import { resolveCreateSlug } from "./slug"
import {
  mapPageWriteError,
  newPageChannelStatement,
  normalizeTranslations,
  pageIdByPublicId,
  purgePages,
} from "./statements"
import { auditActorOf, type CreatePageInput, type PageAdminCtx, type PageStatus } from "./types"

/**
 * Page + translations + channel links + audit in one `atomic()`. A new record joins the caller's
 * channel and the default channel.
 */
export async function createPage(
  ctx: PageAdminCtx,
  input: CreatePageInput,
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  const translations = normalizeTranslations(input.translations)
  const status: PageStatus = input.status ?? "draft"

  const resolved = await Promise.all(
    translations.map(async (translation) => ({
      ...translation,
      slug: await resolveCreateSlug(p.db, translation.lang, translation.title, translation.slug),
    })),
  )

  const build = (publicId: string): AtomicStatement[] => {
    const pageId = pageIdByPublicId(publicId)
    return [
      p.db
        .insert(pages)
        .values({
          publicId,
          status,
          robots: input.robots ?? null,
          version: 0,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        })
        .toSQL(),
      ...resolved.map((translation) =>
        guardedInsertStatement(
          pageTranslations,
          {
            pageId,
            lang: translation.lang,
            title: translation.title,
            slug: translation.slug,
            bodyMd: translation.bodyMd ?? "",
            seoTitle: translation.seoTitle ?? null,
            seoDescription: translation.seoDescription ?? null,
            createdAt: ctx.now,
            updatedAt: ctx.now,
          },
          sql`1 = 1`,
        ),
      ),
      newPageChannelStatement(publicId, ctx.channel.id, ctx.now),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "pages:write",
          entityType: "page",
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
      publicId = await insertWithPublicId(p, build, { prefix: PUBLIC_ID_PREFIXES.pages })
    }
    await purgePages(p)
    return { publicId, version: 0 }
  } catch (error) {
    mapPageWriteError(error)
  }
}
