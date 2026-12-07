import type { contract } from "@openmers/contract"
import type { ContractRouterClient } from "@orpc/contract"

type Client = ContractRouterClient<typeof contract>
export type RoleListItem = Awaited<ReturnType<Client["admin"]["roles"]["list"]>>[number]
export type RoleDetail = Awaited<ReturnType<Client["admin"]["roles"]["get"]>>
export type RoleCreateInput = Parameters<Client["admin"]["roles"]["create"]>[0]
export type RoleUpdateInput = Parameters<Client["admin"]["roles"]["update"]>[0]

/** Editable role fields; permissions are a set of codes from `admin.roles.permissions`. */
export type RoleFormValues = {
  code: string
  name: string
  description: string
  permissions: string[]
}

export type RoleField = "code" | "name" | "description" | "permissions"
export type FieldErrors = Partial<Record<RoleField | "form", string>>

export const emptyRole: RoleFormValues = {
  code: "",
  name: "",
  description: "",
  permissions: [],
}

export type PermissionGroup = { prefix: string; permissions: string[] }

/** Groups permission codes by the prefix before `:` (e.g. `products:read` → `products`). */
export function groupPermissions(permissions: readonly string[]): PermissionGroup[] {
  const groups = new Map<string, string[]>()
  for (const permission of permissions) {
    const prefix = permission.split(":")[0] ?? permission
    const items = groups.get(prefix)
    if (items) items.push(permission)
    else groups.set(prefix, [permission])
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([prefix, items]) => ({ prefix, permissions: [...items].sort() }))
}

export function toValues(role: RoleDetail): RoleFormValues {
  return {
    code: role.code,
    name: role.name,
    description: role.description ?? "",
    permissions: [...role.permissions],
  }
}

const CODE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/

function validate(values: RoleFormValues, isCreate: boolean, errors: FieldErrors): void {
  if (isCreate) {
    const code = values.code.trim()
    if (code === "") errors.code = "Code is required."
    else if (!CODE.test(code)) {
      errors.code = "Use letters, digits, `_` or `-`, starting with a letter (max 64)."
    }
  }
  const name = values.name.trim()
  if (name === "") errors.name = "Name is required."
  else if (name.length > 100) errors.name = "Name must be at most 100 characters."
  if (values.description.trim().length > 500) {
    errors.description = "Description must be at most 500 characters."
  }
}

/** An empty description is sent as `null` (no description), never as an empty string. */
function description(values: RoleFormValues): string | null {
  const text = values.description.trim()
  return text === "" ? null : text
}

export function buildCreate(values: RoleFormValues): {
  input: RoleCreateInput
  errors: FieldErrors
} {
  const errors: FieldErrors = {}
  validate(values, true, errors)
  return {
    input: {
      code: values.code.trim(),
      name: values.name.trim(),
      description: description(values),
      permissions: [...values.permissions],
    },
    errors,
  }
}

/** Order-insensitive comparison: `setPermissions` replaces the whole set. */
export function samePermissions(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false
  const set = new Set(right)
  return left.every((permission) => set.has(permission))
}

export function buildUpdate(
  base: RoleDetail,
  values: RoleFormValues,
): {
  input: RoleUpdateInput
  permissions: string[]
  permissionsChanged: boolean
  errors: FieldErrors
} {
  const errors: FieldErrors = {}
  validate(values, false, errors)
  return {
    input: {
      publicId: base.publicId,
      patch: { name: values.name.trim(), description: description(values) },
    },
    permissions: [...values.permissions],
    permissionsChanged: !samePermissions(base.permissions, values.permissions),
    errors,
  }
}
