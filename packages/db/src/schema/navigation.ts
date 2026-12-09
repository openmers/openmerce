import { sql } from "drizzle-orm"
import {
  type AnySQLiteColumn,
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"
import { channels } from "./channels"
import { createdAt, publicId, updatedAt } from "./columns"

// Navigation (02-ticaret, 13-icerik-ve-gezinme): one named menu per channel and its ordered tree.
// `version` guards concurrent whole-tree writes (the tree is always replaced as a unit).

export const MENU_TARGET_TYPES = ["url", "collection", "product", "page", "post"] as const

export const menus = sqliteTable(
  "menus",
  {
    id: integer("id").primaryKey(),
    publicId: publicId(),
    channelId: integer("channel_id")
      .notNull()
      .references(() => channels.id),
    handle: text("handle").notNull(),
    title: text("title").notNull(),
    version: integer("version").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("menus_public_id_uq").on(t.publicId),
    uniqueIndex("menus_channel_handle_uq").on(t.channelId, t.handle),
    check(
      "menus_handle_ck",
      sql`length(${t.handle}) BETWEEN 1 AND 40 AND ${t.handle} NOT GLOB '*[^a-z0-9-]*'`,
    ),
    check("menus_title_ck", sql`length(${t.title}) BETWEEN 1 AND 200`),
  ],
)

export const menuItems = sqliteTable(
  "menu_items",
  {
    id: integer("id").primaryKey(),
    menuId: integer("menu_id")
      .notNull()
      .references(() => menus.id),
    parentId: integer("parent_id").references((): AnySQLiteColumn => menuItems.id),
    position: integer("position").notNull(),
    label: text("label").notNull(),
    targetType: text("target_type", { enum: MENU_TARGET_TYPES }).notNull(),
    /** URL for `url`, target `public_id` otherwise. */
    target: text("target").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("menu_items_menu_parent_position_idx").on(t.menuId, t.parentId, t.position),
    check(
      "menu_items_target_type_ck",
      sql`${t.targetType} IN ('url', 'collection', 'product', 'page', 'post')`,
    ),
    check("menu_items_label_ck", sql`length(${t.label}) BETWEEN 1 AND 120`),
    check("menu_items_position_ck", sql`${t.position} >= 0`),
  ],
)
