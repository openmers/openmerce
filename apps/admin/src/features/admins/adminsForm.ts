import type { contract } from "@openmers/contract"
import type { ContractRouterClient } from "@orpc/contract"

type Client = ContractRouterClient<typeof contract>
export type AdminListItem = Awaited<ReturnType<Client["admin"]["admins"]["list"]>>[number]
export type AdminDetail = Awaited<ReturnType<Client["admin"]["admins"]["get"]>>
export type AdminAssignment = AdminDetail["assignments"][number]
export type AdminStatus = AdminDetail["status"]
export type InviteInput = Parameters<Client["admin"]["invites"]["create"]>[0]

export type ChannelOption = { id: string; code: string }
export type RoleOption = { publicId: string; code: string; name: string }

/** Sentinel for the channel select's "Everywhere" option (`null` in the API). */
export const EVERYWHERE = "everywhere"

export function toChannelValue(channelId: string | null): string {
  return channelId ?? EVERYWHERE
}

export function fromChannelValue(value: string): string | null {
  return value === EVERYWHERE ? null : value
}

export function channelCode(
  channels: ChannelOption[] | undefined,
  channelId: string | null,
): string {
  if (!channelId) return "everywhere"
  return channels?.find((channel) => channel.id === channelId)?.code ?? channelId
}

export function assignmentLabel(
  assignment: { roleCode: string; channelId: string | null },
  channels: ChannelOption[] | undefined,
): string {
  return `${assignment.roleCode} @ ${channelCode(channels, assignment.channelId)}`
}

export function assignmentsLabel(
  assignments: { roleCode: string; channelId: string | null }[],
  channels: ChannelOption[] | undefined,
): string {
  if (assignments.length === 0) return "No assignments"
  return assignments.map((assignment) => assignmentLabel(assignment, channels)).join(", ")
}

export function statusLabel(status: AdminStatus): string {
  if (status === "invited") return "Invited"
  if (status === "suspended") return "Suspended"
  return "Active"
}

export function statusColor(status: AdminStatus): "green" | "red" | "blue" {
  if (status === "invited") return "blue"
  if (status === "suspended") return "red"
  return "green"
}

export type AssignmentDraft = { id: number; roleId: string; channelId: string | null }

export type InviteValues = {
  email: string
  name: string
  assignments: AssignmentDraft[]
}

export type InviteErrors = {
  email?: string
  name?: string
  assignments?: string
  form?: string
}

export const emptyInvite: InviteValues = { email: "", name: "", assignments: [] }

/** Approximates the contract's email rule; the API still validates the address. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Builds the invite payload; empty optional fields are omitted, never sent as blanks. */
export function buildInvite(values: InviteValues): {
  input: InviteInput
  errors: InviteErrors
} {
  const errors: InviteErrors = {}
  const email = values.email.trim()
  if (email === "") errors.email = "Email is required."
  else if (email.length > 254 || !EMAIL.test(email)) {
    errors.email = "Enter a valid email address."
  }
  const name = values.name.trim()
  if (name.length > 100) errors.name = "Name must be at most 100 characters."

  const assignments: { roleId: string; channelId: string | null }[] = []
  for (const draft of values.assignments) {
    if (draft.roleId === "") {
      errors.assignments = "Choose a role for each assignment, or remove the empty one."
      break
    }
    assignments.push({ roleId: draft.roleId, channelId: draft.channelId })
  }

  return {
    input: {
      email,
      ...(name === "" ? {} : { name }),
      ...(assignments.length === 0 ? {} : { assignments }),
    },
    errors,
  }
}
