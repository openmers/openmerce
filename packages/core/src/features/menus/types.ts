import type { Ctx } from "../../ctx"
import { DomainError, registerDomainStatus } from "../../errors"
import type { AuditActor } from "../audit"

/** Expected menu admin errors are typed, not values. */
export type MenuErrorCode = "INVALID_INPUT" | "NOT_FOUND" | "CONFLICT"

const MENU_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
} as const satisfies Record<MenuErrorCode, number>
registerDomainStatus(MENU_STATUS)

export class MenuError extends DomainError<MenuErrorCode> {
  constructor(
    readonly code: MenuErrorCode,
    message: string,
  ) {
    super(message, MENU_STATUS[code])
  }
}

export type MenuTargetType = "url" | "collection" | "product" | "page" | "post"

/** One input node; `children` are ordered and become `position`. */
export type MenuItemInput = {
  label: string
  targetType: MenuTargetType
  target: string
  children?: readonly MenuItemInput[]
}

/** One stored node; `broken` marks a non-url target that no longer exists. */
export type MenuItemNode = {
  label: string
  targetType: MenuTargetType
  target: string
  position: number
  broken: boolean
  children: MenuItemNode[]
}

export type MenuDetail = {
  publicId: string
  handle: string
  title: string
  version: number
  items: MenuItemNode[]
  createdAt: number
  updatedAt: number
}

export type MenuListItem = {
  publicId: string
  handle: string
  title: string
  version: number
  createdAt: number
  updatedAt: number
}

export type SetMenuInput = {
  handle: string
  title: string
  /** When given on an existing menu it must match the stored version. */
  version?: number
  items: readonly MenuItemInput[]
}

/** The part of `Ctx` menu reads and writes need. */
export type MenuAdminCtx = Pick<
  Ctx,
  "platform" | "channel" | "actor" | "now" | "requestId" | "lang"
>

/** `audit_log` actor types; anonymous/customer cannot write menus, recorded as system. */
export function auditActorOf(ctx: MenuAdminCtx): AuditActor {
  const { actor } = ctx
  if (actor.type === "admin" || actor.type === "app" || actor.type === "apiKey") {
    return { type: actor.type, id: actor.id }
  }
  return { type: "system" }
}
