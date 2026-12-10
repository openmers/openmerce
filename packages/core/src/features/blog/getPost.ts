import {
  channels,
  media,
  postChannels,
  posts,
  postTagLinks,
  postTags,
  postTranslations,
} from "@openmers/db"
import { and, asc, eq, isNull } from "drizzle-orm"
import { imageView } from "../media"
import type { PostAdminCtx, PostCover, PostDetail, PostStatus } from "./types"

/** Normalized admin read: post, translations, channels and tag ids. */
export async function getPost(
  ctx: Pick<PostAdminCtx, "platform">,
  publicId: string,
): Promise<PostDetail | null> {
  const db = ctx.platform.db
  const row = (
    await db
      .select()
      .from(posts)
      .where(and(eq(posts.publicId, publicId), isNull(posts.deletedAt)))
      .limit(1)
  )[0]
  if (!row) return null

  const [translations, channelRows, tagRows, coverRow] = await Promise.all([
    db
      .select({
        lang: postTranslations.lang,
        title: postTranslations.title,
        slug: postTranslations.slug,
        excerpt: postTranslations.excerpt,
        bodyMd: postTranslations.bodyMd,
        seoTitle: postTranslations.seoTitle,
        seoDescription: postTranslations.seoDescription,
      })
      .from(postTranslations)
      .where(eq(postTranslations.postId, row.id))
      .orderBy(asc(postTranslations.lang)),
    db
      .select({ publicId: channels.publicId })
      .from(postChannels)
      .innerJoin(channels, eq(channels.id, postChannels.channelId))
      .where(eq(postChannels.postId, row.id))
      .orderBy(asc(channels.id)),
    db
      .select({ publicId: postTags.publicId })
      .from(postTagLinks)
      .innerJoin(postTags, eq(postTags.id, postTagLinks.tagId))
      .where(and(eq(postTagLinks.postId, row.id), isNull(postTags.deletedAt)))
      .orderBy(asc(postTags.id)),
    row.coverMediaId === null
      ? []
      : db
          .select({
            publicId: media.publicId,
            key: media.key,
            width: media.width,
            height: media.height,
            sizes: media.sizes,
          })
          .from(media)
          .where(eq(media.id, row.coverMediaId))
          .limit(1),
  ])

  const storedCover = coverRow[0]
  const cover: PostCover | null = storedCover
    ? {
        url: imageView(ctx.platform.storage, {
          key: storedCover.key,
          width: storedCover.width ?? null,
          height: storedCover.height ?? null,
          sizes: storedCover.sizes ?? [],
        }).url,
      }
    : null

  return {
    publicId: row.publicId,
    version: row.version,
    status: row.status as PostStatus,
    publishedAt: row.publishedAt ?? null,
    authorName: row.authorName ?? null,
    robots: row.robots,
    coverMediaId: storedCover?.publicId ?? null,
    cover,
    translations: translations.map((entry) => ({
      lang: entry.lang,
      title: entry.title,
      slug: entry.slug,
      excerpt: entry.excerpt ?? null,
      bodyMd: entry.bodyMd,
      seoTitle: entry.seoTitle ?? null,
      seoDescription: entry.seoDescription ?? null,
    })),
    channelIds: channelRows.map((entry) => entry.publicId),
    tagIds: tagRows.map((entry) => entry.publicId),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}
