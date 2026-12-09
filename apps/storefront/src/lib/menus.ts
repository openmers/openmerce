import { createShopApi, type ShopClient } from "./api"

/** One API menu entry as the shop client's `catalog.menu` output exposes it. */
export type ShopMenuItem = Awaited<ReturnType<ShopClient["catalog"]["menu"]>>["items"][number]

/** A renderable menu link: the API's label and guarded href, capped at two levels. */
export type MenuLink = { label: string; href: string; children: MenuLink[] }
export type Menus = { main: MenuLink[]; footer: MenuLink[] }

const emptyMenus = (): Menus => ({ main: [], footer: [] })

/** Keep http(s) and single-slash site paths; drop protocol-relative and every other scheme. */
export function isSafeMenuHref(href: string): boolean {
  if (/^https?:\/\//i.test(href)) return true
  return href.startsWith("/") && !href.startsWith("//")
}

/** Pure projection: drops unsafe hrefs and caps rendering at two levels (top level + children). */
export function toMenuLinks(items: readonly ShopMenuItem[], depth = 1): MenuLink[] {
  const links: MenuLink[] = []
  for (const item of items) {
    if (!isSafeMenuHref(item.href)) continue
    links.push({
      label: item.label,
      href: item.href,
      children: depth < 2 ? toMenuLinks(item.children, depth + 1) : [],
    })
  }
  return links
}

/**
 * Loads the `main` and `footer` menus in parallel. A broken menu never breaks a page: any failure
 * returns empty menus so the layout renders without navigation.
 */
export async function loadMenus(
  _request: Request,
  lang?: string,
  api: ShopClient = createShopApi(lang),
): Promise<Menus> {
  try {
    const [main, footer] = await Promise.all([
      api.catalog.menu({ handle: "main", lang }),
      api.catalog.menu({ handle: "footer", lang }),
    ])
    return { main: toMenuLinks(main.items), footer: toMenuLinks(footer.items) }
  } catch {
    return emptyMenus()
  }
}
