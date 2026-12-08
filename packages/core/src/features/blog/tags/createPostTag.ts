import { postTags, postTagTranslations } from "@openmers/db"
import { sql } from "drizzle-orm"
import { type AtomicStatement, guardedInsertStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../../ids"
import { purgeBlog } from "../statements"
import { auditActorOf, type PostAdminCtx } from "../types"
import { resolveCreateSlug } from "./slug"
import { mapTagWriteError, normalizeTranslations, tagIdByPublicId } from "./statements"
import type { CreatePostTagInput } from "./types"

/** Tag + translations + audit in one `atomic()`; tags are global (no channel links). */
export async function createPostTag(
  ctx: PostAdminCtx,
  input: CreatePostTagInput,
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  const translations = normalizeTranslations(input.translations)
  const resolved = await Promise.all(
    translations.map(async (translation) => ({
      ...translation,
      slug: await resolveCreateSlug(p.db, translation.lang, translation.name, translation.slug),
    })),
  )

  const build = (publicId: string): AtomicStatement[] => {
    const tagId = tagIdByPublicId(publicId)
    return [
      p.db
        .insert(postTags)
        .values({ publicId, version: 0, createdAt: ctx.now, updatedAt: ctx.now })
        .toSQL(),
      ...resolved.map((translation) =>
        guardedInsertStatement(
          postTagTranslations,
          {
            tagId,
            lang: translation.lang,
            name: translation.name,
            slug: translation.slug,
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
          entityType: "post_tag",
          entityPublicId: publicId,
          channelId: ctx.channel.id,
          after: { publicId, langs: resolved.map((translation) => translation.lang) },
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
      publicId = await insertWithPublicId(p, build, { prefix: PUBLIC_ID_PREFIXES.post_tags })
    }
    await purgeBlog(p)
    return { publicId, version: 0 }
  } catch (error) {
    mapTagWriteError(error)
  }
}
