import { createShopApi, type ShopClient } from "./api"
import { buildPath } from "./routes"

export type LegalLink = { role: string; label: string; href: string }

const LABELS: Record<string, string> = {
  terms: "Terms",
  privacy: "Privacy",
  returns: "Returns",
  shipping: "Shipping",
  "distance-sales": "Distance sales",
}

/**
 * Legal page links for the current channel and language. A failure never breaks a page: it returns
 * an empty list so the layout renders without the links.
 */
export async function loadLegalPages(
  _request: Request,
  lang: string,
  defaultLang: string,
  api: ShopClient = createShopApi(lang),
): Promise<LegalLink[]> {
  try {
    const data = await api.catalog.legalPages()
    return data.items.map((item) => ({
      role: item.role,
      label: LABELS[item.role] ?? item.role,
      href: buildPath({ lang, section: "pages", slug: item.slug }, defaultLang),
    }))
  } catch {
    return []
  }
}
