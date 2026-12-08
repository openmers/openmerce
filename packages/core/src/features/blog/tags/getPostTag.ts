import { postTags, postTagTranslations } from "@openmers/db"
import { and, asc, eq, isNull } from "drizzle-orm"
import type { PostAdminCtx } from "../types"
import type { PostTagDetail } from "./types"

/** Normalized admin read: one tag and its translations. */
export async function getPostTag(
  ctx: Pick<PostAdminCtx, "platform">,
  publicId: string,
): Promise<PostTagDetail | null> {
  const db = ctx.platform.db
  const row = (
    await db
      .select()
      .from(postTags)
      .where(and(eq(postTags.publicId, publicId), isNull(postTags.deletedAt)))
      .limit(1)
  )[0]
  if (!row) return null

  const translations = await db
    .select({
      lang: postTagTranslations.lang,
      name: postTagTranslations.name,
      slug: postTagTranslations.slug,
    })
    .from(postTagTranslations)
    .where(eq(postTagTranslations.tagId, row.id))
    .orderBy(asc(postTagTranslations.lang))

  return {
    publicId: row.publicId,
    version: row.version,
    translations,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}
