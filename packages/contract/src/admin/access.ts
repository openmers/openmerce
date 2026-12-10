import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

// Admin roles and admin users (06-guvenlik-ve-yetki "Roles and permissions"). Roles are
// channel-agnostic permission sets; assignments carry the channel (`null` = every channel). Granting
// is limited to what the actor holds in the target scope; the writes stay human-only (agentExempt.ts).

const publicIdSchema = z.string().min(1).max(64)
const permissionSchema = z.string().min(3).max(100)
const okSchema = z.object({ ok: z.literal(true) })

/** One assignment: role `public_id` + channel `public_id`, or `null` for every channel. */
export const roleAssignmentInputSchema = z.object({
  roleId: publicIdSchema,
  channelId: publicIdSchema.nullable(),
})

const roleSchema = z.object({
  publicId: z.string(),
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  isSystem: z.boolean(),
  permissions: z.array(z.string()),
  assignmentCount: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

const adminSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  email: z.string(),
  status: z.enum(["invited", "active", "suspended"]),
  assignments: z.array(roleAssignmentInputSchema.extend({ roleCode: z.string() })),
  createdAt: z.number().int(),
})

/** Input of `admin.roles.create`; exported so clients validate forms with the same rules. */
export const roleCreateInputSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/),
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).nullish(),
  permissions: z.array(permissionSchema).max(200).optional(),
})

export const roleUpdateInputSchema = z.object({
  publicId: publicIdSchema,
  patch: z.object({
    name: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().max(500).nullish(),
  }),
})

const assignmentSchema = roleAssignmentInputSchema.extend({ adminId: publicIdSchema })

export const adminRoles = {
  list: adminProcedure("roles:read")
    .meta(agentTool({ risk: "read", summary: "List admin roles with their permissions." }))
    .output(z.array(roleSchema)),
  get: adminProcedure("roles:read")
    .meta(agentTool({ risk: "read", summary: "Read one admin role with its permissions." }))
    .input(z.object({ publicId: publicIdSchema }))
    .output(roleSchema),
  /** The permission dictionary (core + registered apps) for the role editor. */
  permissions: adminProcedure("roles:read")
    .meta(agentTool({ risk: "read", summary: "List every permission code a role can contain." }))
    .output(z.array(z.string())),
  create: adminProcedure("roles:write")
    .input(roleCreateInputSchema)
    .output(z.object({ ok: z.literal(true), publicId: z.string() })),
  /** Name/description only; system roles answer 409 `SYSTEM_ROLE`. */
  update: adminProcedure("roles:write")
    .input(roleUpdateInputSchema)
    .output(z.object({ ok: z.literal(true), publicId: z.string() })),
  /** 409 `CONFLICT` while the role is assigned. */
  delete: adminProcedure("roles:write")
    .input(z.object({ publicId: publicIdSchema }))
    .output(z.object({ ok: z.literal(true), publicId: z.string() })),
  /** Replaces the set; holders' sessions are renewed. 403 when a changed permission is not yours. */
  setPermissions: adminProcedure("roles:write")
    .input(z.object({ publicId: publicIdSchema, permissions: z.array(permissionSchema).max(200) }))
    .output(
      z.object({ ok: z.literal(true), publicId: z.string(), permissions: z.array(z.string()) }),
    ),
}

export const adminAdmins = {
  list: adminProcedure("admins:read")
    .meta(
      agentTool({ risk: "read", summary: "List admin users with status and role assignments." }),
    )
    .output(z.array(adminSchema)),
  get: adminProcedure("admins:read")
    .meta(agentTool({ risk: "read", summary: "Read one admin user with their role assignments." }))
    .input(z.object({ publicId: publicIdSchema }))
    .output(adminSchema),
  /** 403 for yourself or a role you could not grant in that scope. */
  assign: adminProcedure("admins:write").input(assignmentSchema).output(okSchema),
  /** 409 `LAST_SUPERADMIN` for the last SuperAdmin assignment. */
  unassign: adminProcedure("admins:write").input(assignmentSchema).output(okSchema),
  /** `active` ↔ `suspended`; never yourself, never an invited admin. */
  setStatus: adminProcedure("admins:write")
    .input(z.object({ adminId: publicIdSchema, status: z.enum(["active", "suspended"]) }))
    .output(okSchema),
}

// Machine API keys: the plain key is returned once by `create`; only its digest is stored. A key may
// carry only permissions the caller holds in every channel it targets (same rule as role grants).

const apiKeySchema = z.object({
  publicId: z.string(),
  name: z.string(),
  /** First characters of the key, for recognising it; never enough to use it. */
  keyPrefix: z.string(),
  permissions: z.array(z.string()),
  /** Channel `public_id`s; `null` = every channel. */
  channelIds: z.array(z.string()).nullable(),
  lastUsedAt: z.number().int().nullable(),
  /** Epoch ms after which the key is refused; `null` = never expires. */
  expiresAt: z.number().int().nullable(),
  revokedAt: z.number().int().nullable(),
  createdAt: z.number().int(),
})

export const adminApiKeys = {
  list: adminProcedure("apiKeys:read")
    .meta(agentTool({ risk: "read", summary: "List machine API keys without their secrets." }))
    .output(z.array(apiKeySchema)),
  /** 403 when a permission or channel is outside the caller's own grants. */
  create: adminProcedure("apiKeys:write")
    .meta(
      agentTool({
        risk: "external",
        summary: "Issue a machine API key; the secret is shown once in the result.",
      }),
    )
    .input(
      z.object({
        name: z.string().trim().min(1).max(100),
        permissions: z.array(permissionSchema).min(1).max(200),
        /** Channel `public_id`s; omit for every channel. */
        channelIds: z.array(publicIdSchema).min(1).max(50).optional(),
        prefix: z.enum(["live", "test"]).default("live"),
        /** Epoch ms, in the future; omit for a key that never expires. */
        expiresAt: z.number().int().positive().optional(),
      }),
    )
    .output(
      z.object({
        ok: z.literal(true),
        publicId: z.string(),
        key: z.string(),
        keyPrefix: z.string(),
      }),
    ),
  /** Idempotent: revoking a revoked key succeeds and writes nothing. */
  revoke: adminProcedure("apiKeys:write")
    .meta(agentTool({ risk: "destructive", summary: "Revoke a machine API key for good." }))
    .input(z.object({ publicId: publicIdSchema }))
    .output(okSchema),
}
