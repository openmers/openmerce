import { z } from "zod"
import { customerDataExportSchema } from "../shared/customerExport"
import { procedure } from "../shared/procedure"

// Shop account endpoints (11-musteriler §9): RPC only (POST), every response `no-store`, the customer comes
// from the `om_s` session and core queries filter by it (another customer's record is 404).

export const customerPasswordSchema = z.string().min(8).max(128)
export const customerEmailSchema = z.email().max(254)

const okOutput = z.object({ ok: z.literal(true) })
const versionOutput = z.object({ version: z.number().int() })
const consentOutput = z.object({ marketingEmail: z.boolean() })

const text = (max: number) => z.string().max(max).nullish()

/** Generic address shape; country rules are checked in core (`parseAddress`). */
export const shopAddressInput = z.object({
  label: text(50),
  firstName: text(100),
  lastName: text(100),
  company: text(200),
  addressLine1: z.string().min(1).max(200),
  addressLine2: text(200),
  city: z.string().min(1).max(100),
  region: text(100),
  district: text(100),
  postalCode: text(12),
  country: z.string().length(2),
  phone: text(16),
  taxId: text(50),
  taxIdType: text(30),
})

export const shopAddressOutput = z.object({
  id: z.string(),
  label: z.string().nullable(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  company: z.string().nullable(),
  addressLine1: z.string(),
  addressLine2: z.string().nullable(),
  city: z.string(),
  region: z.string().nullable(),
  district: z.string().nullable(),
  postalCode: z.string().nullable(),
  country: z.string(),
  phone: z.string().nullable(),
  taxId: z.string().nullable(),
  taxIdType: z.string().nullable(),
  isDefaultShipping: z.boolean(),
  isDefaultBilling: z.boolean(),
})

const version = z.number().int().min(0)
const addressId = z.string().min(1).max(64)

export const shopAccount = {
  auth: {
    /** Always `ok` (also for an existing email: no account enumeration); a verification email is queued. */
    signUp: procedure
      .input(
        z.object({
          email: customerEmailSchema,
          password: customerPasswordSchema,
          name: z.string().trim().max(100).optional(),
        }),
      )
      .output(okOutput),
    /** Token from the verification email; binds the customer record. */
    verifyEmail: procedure.input(z.object({ token: z.string().min(1).max(2048) })).output(okOutput),
    /** Always `ok` (unknown, verified and over-budget addresses too); a new link is queued when allowed. */
    resendVerification: procedure.input(z.object({ email: customerEmailSchema })).output(okOutput),
    /** Cookie `om_s`; wrong password, unknown and unverified accounts get the same 401. */
    signIn: procedure
      .input(z.object({ email: customerEmailSchema, password: customerPasswordSchema }))
      .output(okOutput),
    signOut: procedure.output(okOutput),
    /** Always `ok` (also for an unknown e-mail: no account enumeration); the reset mail is an outbox row. */
    requestPasswordReset: procedure
      .input(z.object({ email: customerEmailSchema }))
      .output(okOutput),
    /** Token from the reset mail + the new password; unknown, expired and used tokens get the same error. */
    confirmPasswordReset: procedure
      .input(z.object({ token: z.string().min(1).max(2048), password: customerPasswordSchema }))
      .output(okOutput),
  },
  me: procedure.output(
    z.object({
      customer: z.object({
        id: z.string(),
        email: z.string(),
        firstName: z.string().nullable(),
        lastName: z.string().nullable(),
        version: z.number().int(),
      }),
      /** Pending erasure request clock, or `null` when none is pending. */
      deletionRequestedAt: z.number().int().nullable(),
    }),
  ),
  /** Asks for erasure of the session customer after a 10-day wait; repeating it keeps the first date. */
  requestDeletion: procedure.output(okOutput),
  /** Withdraws a pending erasure request; `ok` also when none is pending. */
  cancelDeletion: procedure.output(okOutput),
  /** The session customer's own personal data as JSON (right of access). */
  exportData: procedure.output(customerDataExportSchema),
  addresses: {
    list: procedure.output(
      z.object({ version: z.number().int(), items: z.array(shopAddressOutput) }),
    ),
    create: procedure
      .input(
        z.object({
          version,
          address: shopAddressInput,
          defaultShipping: z.boolean().optional(),
          defaultBilling: z.boolean().optional(),
        }),
      )
      .output(z.object({ id: z.string(), version: z.number().int() })),
    update: procedure
      .input(z.object({ id: addressId, version, address: shopAddressInput }))
      .output(versionOutput),
    delete: procedure.input(z.object({ id: addressId, version })).output(versionOutput),
    setDefault: procedure
      .input(z.object({ id: addressId, version, kind: z.enum(["shipping", "billing"]) }))
      .output(versionOutput),
  },
  consent: {
    /** The session customer's marketing e-mail consent; `false` when none was ever recorded. */
    get: procedure.output(consentOutput),
    /** Appends a consent log row (source `account`); the log is never updated. */
    set: procedure.input(z.object({ marketingEmail: z.boolean() })).output(consentOutput),
    /** Public: signed token from a marketing mail; always `ok` (bad tokens too, no account disclosure). */
    unsubscribe: procedure.input(z.object({ token: z.string().min(1).max(1024) })).output(okOutput),
  },
}
