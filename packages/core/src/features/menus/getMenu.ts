import { collections, menuItems, menus, pages, posts, products } from "@openmers/db"
import { and, asc, eq, inArray, isNull } from "drizzle-orm"
import type { Db } from "../../platform"
import type { MenuAdminCtx, MenuDetail, MenuItemNode, MenuTargetType } from "./types"
import { normalizeMenuHandle } from "./validation"

type ExistingTargets = Record<MenuTargetType, Set<string>>

/** One query per non-url target type, independent of item count. */
async function loadExistingTargets(
  db: Db,
  rows: readonly { targetType: MenuTargetType; target: string }[],
): Promise<ExistingTargets> {
  const ids: Record<MenuTargetType, Set<string>> = {
    url: new Set(),
    collection: new Set(),
    product: new Set(),
    page: new Set(),
    post: new Set(),
  }
  for (const row of rows) {
    if (row.targetType !== "url") ids[row.targetType].add(row.target)
  }
  const existing: ExistingTargets = {
    url: new Set(),
    collection: new Set(),
    product: new Set(),
    page: new Set(),
    post: new Set(),
  }
  const collect = async (type: MenuTargetType, query: Promise<{ publicId: string }[]>) => {
    for (const row of await query) existing[type].add(row.publicId)
  }
  const jobs: Promise<void>[] = []
  if (ids.collection.size > 0) {
    jobs.push(
      collect(
        "collection",
        db
          .select({ publicId: collections.publicId })
          .from(collections)
          .where(
            and(inArray(collections.publicId, [...ids.collection]), isNull(collections.deletedAt)),
          ),
      ),
    )
  }
  if (ids.product.size > 0) {
    jobs.push(
      collect(
        "product",
        db
          .select({ publicId: products.publicId })
          .from(products)
          .where(and(inArray(products.publicId, [...ids.product]), isNull(products.deletedAt))),
      ),
    )
  }
  if (ids.page.size > 0) {
    jobs.push(
      collect(
        "page",
        db
          .select({ publicId: pages.publicId })
          .from(pages)
          .where(and(inArray(pages.publicId, [...ids.page]), isNull(pages.deletedAt))),
      ),
    )
  }
  if (ids.post.size > 0) {
    jobs.push(
      collect(
        "post",
        db
          .select({ publicId: posts.publicId })
          .from(posts)
          .where(and(inArray(posts.publicId, [...ids.post]), isNull(posts.deletedAt))),
      ),
    )
  }
  await Promise.all(jobs)
  return existing
}

/** Normalized read: the menu of the current channel with a nested, ordered tree. */
export async function getMenu(
  ctx: Pick<MenuAdminCtx, "platform" | "channel">,
  handle: string,
): Promise<MenuDetail | null> {
  const db = ctx.platform.db
  const normalized = normalizeMenuHandle(handle)
  const row = (
    await db
      .select()
      .from(menus)
      .where(and(eq(menus.channelId, ctx.channel.id), eq(menus.handle, normalized)))
      .limit(1)
  )[0]
  if (!row) return null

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
    .where(eq(menuItems.menuId, row.id))
    // Parents are inserted before children, so id order lets the tree be linked in one pass.
    .orderBy(asc(menuItems.id))

  const existing = await loadExistingTargets(db, rows)
  const byId = new Map<number, MenuItemNode>()
  const roots: MenuItemNode[] = []
  for (const item of rows) {
    const node: MenuItemNode = {
      label: item.label,
      targetType: item.targetType,
      target: item.target,
      position: item.position,
      broken: item.targetType !== "url" && !existing[item.targetType].has(item.target),
      children: [],
    }
    byId.set(item.id, node)
    const parent = item.parentId === null ? undefined : byId.get(item.parentId)
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  const sortByPosition = (nodes: MenuItemNode[]) => {
    nodes.sort((a, b) => a.position - b.position)
    for (const node of nodes) sortByPosition(node.children)
  }
  sortByPosition(roots)

  return {
    publicId: row.publicId,
    handle: row.handle,
    title: row.title,
    version: row.version,
    items: roots,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}
