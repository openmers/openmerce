import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { channels } from "./channels"
import { createdAt, publicId, updatedAt } from "./columns"

// Content pages (02-ticaret): a flat, channel-linked, translated page with Markdown body. No tree.

export const pages = sqliteTable(
  "pages",
  {
    id: integer("id").primaryKey(),
    publicId: publicId(),
    status: text("status").notNull().default("draft"),
    robots: text("robots"),
    version: integer("version").notNull().default(0),
    deletedAt: integer("deleted_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("pages_public_id_uq").on(t.publicId)],
)

export const pageTranslations = sqliteTable(
  "page_translations",
  {
    pageId: integer("page_id")
      .notNull()
      .references(() => pages.id),
    lang: text("lang").notNull(),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    bodyMd: text("body_md").notNull().default(""),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: "page_translations_pk", columns: [t.pageId, t.lang] }),
    uniqueIndex("page_translations_slug_uq").on(t.lang, t.slug),
  ],
)

export const pageChannels = sqliteTable(
  "page_channels",
  {
    pageId: integer("page_id")
      .notNull()
      .references(() => pages.id),
    channelId: integer("channel_id")
      .notNull()
      .references(() => channels.id),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "page_channels_pk", columns: [t.pageId, t.channelId] }),
    index("page_channels_channel_idx").on(t.channelId, t.pageId),
  ],
)
