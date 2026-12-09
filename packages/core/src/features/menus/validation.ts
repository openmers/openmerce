import { MenuError, type MenuItemInput, type MenuTargetType } from "./types"

export const MENU_MAX_ITEMS = 100
export const MENU_MAX_DEPTH = 3
export const MENU_MAX_LABEL_LENGTH = 120
export const MENU_MAX_TARGET_LENGTH = 64
const MENU_MAX_URL_LENGTH = 2048
const MENU_MAX_TITLE_LENGTH = 200
const HANDLE_RE = /^[a-z0-9-]{1,40}$/
const TARGET_TYPES: readonly MenuTargetType[] = ["url", "collection", "product", "page", "post"]

export type FlatMenuItem = {
  /** Index path from the root, e.g. `[2, 0]` = first child of the third root item. */
  path: number[]
  position: number
  label: string
  targetType: MenuTargetType
  target: string
}

export function normalizeMenuHandle(handle: string): string {
  const trimmed = handle.trim()
  if (!HANDLE_RE.test(trimmed)) {
    throw new MenuError("INVALID_INPUT", "handle must be 1-40 lowercase letters, digits or hyphens")
  }
  return trimmed
}

export function normalizeMenuTitle(title: string): string {
  const trimmed = title.trim()
  if (trimmed.length === 0 || trimmed.length > MENU_MAX_TITLE_LENGTH) {
    throw new MenuError("INVALID_INPUT", "title must be 1-200 characters")
  }
  return trimmed
}

/** Absolute http(s) or a site-relative path; `javascript:` and other schemes are rejected. */
function isAllowedUrl(value: string): boolean {
  if (value.startsWith("https://") || value.startsWith("http://")) return true
  return value.startsWith("/") && !value.startsWith("//")
}

function normalizeTarget(targetType: MenuTargetType, target: string): string {
  const trimmed = target.trim()
  if (targetType === "url") {
    if (trimmed.length === 0 || trimmed.length > MENU_MAX_URL_LENGTH || !isAllowedUrl(trimmed)) {
      throw new MenuError(
        "INVALID_INPUT",
        "url must start with https://, http:// or a site-relative path",
      )
    }
    return trimmed
  }
  if (trimmed.length === 0 || trimmed.length > MENU_MAX_TARGET_LENGTH) {
    throw new MenuError("INVALID_INPUT", `${targetType} target must be a public id`)
  }
  return trimmed
}

function visit(
  items: readonly MenuItemInput[],
  depth: number,
  parentPath: readonly number[],
  out: FlatMenuItem[],
): void {
  if (depth > MENU_MAX_DEPTH) {
    throw new MenuError("INVALID_INPUT", `menu depth exceeds ${MENU_MAX_DEPTH}`)
  }
  for (const [index, item] of items.entries()) {
    if (!TARGET_TYPES.includes(item.targetType)) {
      throw new MenuError("INVALID_INPUT", `unknown target type: ${item.targetType}`)
    }
    const label = item.label.trim()
    if (label.length === 0 || label.length > MENU_MAX_LABEL_LENGTH) {
      throw new MenuError("INVALID_INPUT", "label must be 1-120 characters")
    }
    const path = [...parentPath, index]
    out.push({
      path,
      position: index,
      label,
      targetType: item.targetType,
      target: normalizeTarget(item.targetType, item.target),
    })
    if (out.length > MENU_MAX_ITEMS) {
      throw new MenuError("INVALID_INPUT", `menu has more than ${MENU_MAX_ITEMS} items`)
    }
    if (item.children && item.children.length > 0) visit(item.children, depth + 1, path, out)
  }
}

/** Validates the whole tree and flattens it in display order (parents before children). */
export function flattenMenuItems(items: readonly MenuItemInput[]): FlatMenuItem[] {
  const out: FlatMenuItem[] = []
  visit(items, 1, [], out)
  return out
}
