import { menuItems, menus } from "@openmers/db"
import { and, asc, eq } from "drizzle-orm"
import type { CatalogIndexCtx } from "../shared"
import { hrefOf, type Section } from "./path"
import { collectIds, type MenuTargetType, resolveTargets } from "./targets"

export type ShopMenuItem = {
  label: string
  href: string
  children: ShopMenuItem[]
}

export type ShopMenu = {
  publicId: string
  handle: string
  items: ShopMenuItem[]
}

type RawNode = {
  id: number
  parentId: number | null
  position: number
  label: string
  targetType: MenuTargetType
  target: string
  children: RawNode[]
}

const SECTION_OF: Record<Exclude<MenuTargetType, "url">, Section> = {
  collection: "collections",
  product: "products",
  page: "pages",
  post: "blog",
}

/**
 * Storefront navigation read: the current channel's menu with resolved `href`s. A target that is
 * broken, unpublished, deleted or outside the channel is dropped together with its children. An
 * unknown or malformed handle reads as an empty menu, never an error.
 */
export async function getShopMenu(
  ctx: CatalogIndexCtx,
  handle: string,
  lang?: string,
  now = Date.now(),
): Promise<ShopMenu | null> {
  const db = ctx.platform.db
  const requested = lang ?? ctx.lang
  const defaultLang = ctx.channel.defaultLang
  const displayLang = ctx.channel.langs.includes(requested) ? requested : defaultLang
  const langs = [...new Set([displayLang, defaultLang])]
  const normalized = handle.trim()
  if (!/^[a-z0-9-]{1,40}$/.test(normalized)) return null

  const menu = (
    await db
      .select({ id: menus.id, publicId: menus.publicId, handle: menus.handle })
      .from(menus)
      .where(and(eq(menus.channelId, ctx.channel.id), eq(menus.handle, normalized)))
      .limit(1)
  )[0]
  if (!menu) return null

  const rows = await db
    .select({
      id: menuItems.id,
      parentId: menuItems.parentId,
      position: menuItems.position,
      label: menuItems.label,
      targetType: menuItems.targetType,
      target: menuItems.target,
    })
    .from(menuItems)
    .where(eq(menuItems.menuId, menu.id))
    // Parents are inserted before children, so id order links the tree in one pass.
    .orderBy(asc(menuItems.id))

  const nodes: RawNode[] = rows.map((row) => ({ ...row, children: [] }))
  const byId = new Map<number, RawNode>()
  const roots: RawNode[] = []
  for (const node of nodes) {
    byId.set(node.id, node)
    const parent = node.parentId === null ? undefined : byId.get(node.parentId)
    if (parent) parent.children.push(node)
    else roots.push(node)
  }

  const resolved = await resolveTargets(
    db,
    collectIds(nodes),
    ctx.channel.id,
    langs,
    displayLang,
    defaultLang,
    now,
  )

  const render = (node: RawNode): ShopMenuItem | null => {
    let href: string
    if (node.targetType === "url") {
      href = node.target
    } else {
      const row = resolved[node.targetType].get(node.target)
      if (!row) return null
      href = hrefOf(row.lang, SECTION_OF[node.targetType], row.slug, defaultLang)
    }
    const children = node.children
      .sort((a, b) => a.position - b.position)
      .map(render)
      .filter((child): child is ShopMenuItem => child !== null)
    return { label: node.label, href, children }
  }

  return {
    publicId: menu.publicId,
    handle: menu.handle,
    items: roots
      .sort((a, b) => a.position - b.position)
      .map(render)
      .filter((item): item is ShopMenuItem => item !== null),
  }
}
