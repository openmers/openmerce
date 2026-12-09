import type { MenuItemInput, MenuItemNode, MenuTargetType } from "./menuTypes"
import {
  MENU_MAX_DEPTH,
  MENU_MAX_ITEMS,
  MENU_MAX_LABEL_LENGTH,
  MENU_MAX_TARGET_LENGTH,
  MENU_MAX_TITLE_LENGTH,
  MENU_MAX_URL_LENGTH,
} from "./menuTypes"

export type DraftItem = {
  id: string
  label: string
  targetType: MenuTargetType
  target: string
  /** Read-only flag from the API; never sent back. */
  broken: boolean
  children: DraftItem[]
}

export type MenuErrors = {
  form?: string
  title?: string
  items: Record<string, string>
}

let nextId = 0

export function newDraftItem(): DraftItem {
  nextId += 1
  return {
    id: `mi_${nextId}`,
    label: "",
    targetType: "url",
    target: "",
    broken: false,
    children: [],
  }
}

export function fromNodes(nodes: readonly MenuItemNode[]): DraftItem[] {
  return nodes.map((node) => ({
    id: `mi_${++nextId}`,
    label: node.label,
    targetType: node.targetType,
    target: node.target,
    broken: node.broken,
    children: fromNodes(node.children),
  }))
}

export function countNodes(nodes: readonly MenuItemNode[]): number {
  return nodes.reduce((total, node) => total + 1 + countNodes(node.children), 0)
}

function toInput(items: readonly DraftItem[]): MenuItemInput[] {
  return items.map((item) => {
    const node: MenuItemInput = {
      label: item.label.trim(),
      targetType: item.targetType,
      target: item.target.trim(),
    }
    if (item.children.length > 0) node.children = toInput(item.children)
    return node
  })
}

export function toMenuInput(
  handle: string,
  title: string,
  version: number,
  items: readonly DraftItem[],
): { handle: string; title: string; version: number; items: MenuItemInput[] } {
  return { handle, title: title.trim(), version, items: toInput(items) }
}

export function isAllowedUrl(value: string): boolean {
  if (value.startsWith("https://") || value.startsWith("http://")) return true
  return value.startsWith("/") && !value.startsWith("//")
}

export function updateItem(
  items: readonly DraftItem[],
  id: string,
  patch: Partial<Omit<DraftItem, "id">>,
): DraftItem[] {
  return items.map((item) =>
    item.id === id
      ? { ...item, ...patch }
      : { ...item, children: updateItem(item.children, id, patch) },
  )
}

export function removeItem(items: readonly DraftItem[], id: string): DraftItem[] {
  return items
    .filter((item) => item.id !== id)
    .map((item) => ({ ...item, children: removeItem(item.children, id) }))
}

export function insertChild(
  items: readonly DraftItem[],
  id: string,
  child: DraftItem,
): DraftItem[] {
  return items.map((item) =>
    item.id === id
      ? { ...item, children: [...item.children, child] }
      : { ...item, children: insertChild(item.children, id, child) },
  )
}

export function insertSibling(
  items: readonly DraftItem[],
  id: string,
  child: DraftItem,
): DraftItem[] {
  const index = items.findIndex((item) => item.id === id)
  if (index >= 0) {
    const next = [...items]
    next.splice(index + 1, 0, child)
    return next
  }
  return items.map((item) => ({ ...item, children: insertSibling(item.children, id, child) }))
}

export function moveItem(items: readonly DraftItem[], id: string, offset: number): DraftItem[] {
  const index = items.findIndex((item) => item.id === id)
  if (index >= 0) {
    const target = index + offset
    if (target < 0 || target >= items.length) return [...items]
    const next = [...items]
    const current = next[index] as DraftItem
    next[index] = next[target] as DraftItem
    next[target] = current
    return next
  }
  return items.map((item) => ({ ...item, children: moveItem(item.children, id, offset) }))
}

function validateTarget(item: DraftItem): string | undefined {
  const target = item.target.trim()
  if (target === "") return "Target is required."
  if (item.targetType === "url") {
    if (target.length > MENU_MAX_URL_LENGTH) return "URL is too long."
    if (!isAllowedUrl(target)) return "Use https://, http:// or a site-relative path."
    return undefined
  }
  if (target.length > MENU_MAX_TARGET_LENGTH) return `${item.targetType} id is too long.`
  return undefined
}

function validateItems(
  items: readonly DraftItem[],
  depth: number,
  errors: MenuErrors,
  counter: { count: number },
): void {
  if (depth > MENU_MAX_DEPTH) {
    errors.form ??= `Menus can be at most ${MENU_MAX_DEPTH} levels deep.`
    return
  }
  for (const item of items) {
    counter.count += 1
    const label = item.label.trim()
    let message: string | undefined
    if (label === "") message = "Label is required."
    else if (label.length > MENU_MAX_LABEL_LENGTH) message = "Label is too long."
    else message = validateTarget(item)
    if (message) errors.items[item.id] ??= message
    validateItems(item.children, depth + 1, errors, counter)
  }
}

/** Mirrors the contract limits so invalid trees never reach the API. */
export function validateDraft(title: string, items: readonly DraftItem[]): MenuErrors {
  const errors: MenuErrors = { items: {} }
  const trimmed = title.trim()
  if (trimmed === "") errors.title = "Title is required."
  else if (trimmed.length > MENU_MAX_TITLE_LENGTH) errors.title = "Title is too long."
  const counter = { count: 0 }
  validateItems(items, 1, errors, counter)
  if (counter.count > MENU_MAX_ITEMS) {
    errors.form ??= `A menu can have at most ${MENU_MAX_ITEMS} items.`
  }
  return errors
}

export function hasErrors(errors: MenuErrors): boolean {
  return Boolean(errors.form || errors.title || Object.keys(errors.items).length > 0)
}
