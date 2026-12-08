import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { channels } from "./channels"
import { createdAt, publicId, updatedAt } from "./columns"
import { media } from "./media"

// Blog (02-ticaret): translated Markdown posts with flat tags and per-channel visibility.

export const posts = sqliteTable(
  "posts",
  {
    id: integer("id").primaryKey(),
    publicId: publicId(),
    status: text("status").notNull().default("draft"),
    /** Set on first publish; an admin may edit it. Null while never published. */
    publishedAt: integer("published_at"),
    authorName: text("author_name"),
    coverMediaId: integer("cover_media_id").references(() => media.id),
    robots: text("robots"),
    version: integer("version").notNull().default(0),
    deletedAt: integer("deleted_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("posts_public_id_uq").on(t.publicId),
    index("posts_published_idx").on(t.status, t.publishedAt),
  ],
)

export const postTranslations = sqliteTable(
  "post_translations",
  {
    postId: integer("post_id")
      .notNull()
      .references(() => posts.id),
    lang: text("lang").notNull(),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    excerpt: text("excerpt"),
    bodyMd: text("body_md").notNull().default(""),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: "post_translations_pk", columns: [t.postId, t.lang] }),
    uniqueIndex("post_translations_slug_uq").on(t.lang, t.slug),
  ],
)

export const postTags = sqliteTable(
  "post_tags",
  {
    id: integer("id").primaryKey(),
    publicId: publicId(),
    version: integer("version").notNull().default(0),
    deletedAt: integer("deleted_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("post_tags_public_id_uq").on(t.publicId)],
)

export const postTagTranslations = sqliteTable(
  "post_tag_translations",
  {
    tagId: integer("tag_id")
      .notNull()
      .references(() => postTags.id),
    lang: text("lang").notNull(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: "post_tag_translations_pk", columns: [t.tagId, t.lang] }),
    uniqueIndex("post_tag_translations_slug_uq").on(t.lang, t.slug),
  ],
)

export const postTagLinks = sqliteTable(
  "post_tag_links",
  {
    postId: integer("post_id")
      .notNull()
      .references(() => posts.id),
    tagId: integer("tag_id")
      .notNull()
      .references(() => postTags.id),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "post_tag_links_pk", columns: [t.postId, t.tagId] }),
    index("post_tag_links_tag_idx").on(t.tagId, t.postId),
  ],
)

export const postChannels = sqliteTable(
  "post_channels",
  {
    postId: integer("post_id")
      .notNull()
      .references(() => posts.id),
    channelId: integer("channel_id")
      .notNull()
      .references(() => channels.id),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "post_channels_pk", columns: [t.postId, t.channelId] }),
    index("post_channels_channel_idx").on(t.channelId, t.postId),
  ],
)
