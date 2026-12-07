import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { roleAssignmentInputSchema } from "./access"
import { adminEmailSchema } from "./auth"

// Admin invites (08-kimlik-dogrulama §4): only an invited e-mail may set its first password. The
// plain token is never returned; the mailer reads it from the outbox row.

/** `admin.invites.create`: requires `admins:write`; an existing active/suspended admin is a conflict. */
export const adminInvites = {
  create: adminProcedure("admins:write")
    .input(
      z.object({
        email: adminEmailSchema,
        /** Display name; the e-mail local part when omitted. */
        name: z.string().trim().min(1).max(100).optional(),
        /** Roles the admin holds after accepting; each must be grantable by the caller. */
        assignments: z.array(roleAssignmentInputSchema).max(50).optional(),
      }),
    )
    .output(z.object({ ok: z.literal(true), adminId: z.string() })),
}
