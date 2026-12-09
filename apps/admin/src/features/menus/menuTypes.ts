export type MenuTargetType = "url" | "collection" | "product" | "page" | "post"

export type MenuListItem = {
  publicId: string
  handle: string
  title: string
  version: number
  createdAt: number
  updatedAt: number
}

export type MenuItemNode = {
  label: string
  targetType: MenuTargetType
  target: string
  position: number
  broken: boolean
  children: MenuItemNode[]
}

export type MenuDetail = MenuListItem & { items: MenuItemNode[] }

export type MenuItemInput = {
  label: string
  targetType: MenuTargetType
  target: string
  children?: MenuItemInput[]
}

export const MENU_TARGET_TYPES: readonly MenuTargetType[] = [
  "url",
  "collection",
  "product",
  "page",
  "post",
]

export const MENU_TARGET_LABELS: Record<MenuTargetType, string> = {
  url: "URL",
  collection: "Collection",
  product: "Product",
  page: "Page",
  post: "Post",
}

/** Mirrors `packages/core/src/features/menus/validation.ts`; the API validates again. */
export const MENU_MAX_ITEMS = 100
export const MENU_MAX_DEPTH = 3
export const MENU_MAX_LABEL_LENGTH = 120
export const MENU_MAX_TARGET_LENGTH = 64
export const MENU_MAX_URL_LENGTH = 2048
export const MENU_MAX_TITLE_LENGTH = 200
export const MENU_HANDLE_RE = /^[a-z0-9-]{1,40}$/
