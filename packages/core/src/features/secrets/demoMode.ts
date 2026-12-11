import { DomainError, registerDomainStatus } from "../../errors"
import type { Platform } from "../../platform"
import type { Kek } from "./crypto"

export type SecretErrorCode = "VAULT_ASLEEP" | "SECRET_NOT_FOUND" | "INVALID_SECRET"

const SECRET_STATUS = {
  VAULT_ASLEEP: 503,
  SECRET_NOT_FOUND: 404,
  INVALID_SECRET: 400,
} as const satisfies Record<SecretErrorCode, number>
registerDomainStatus(SECRET_STATUS)

export class SecretError extends DomainError<SecretErrorCode> {
  constructor(
    readonly code: SecretErrorCode,
    message: string,
  ) {
    super(message, SECRET_STATUS[code])
  }
}

/** Without a KEK (or with an empty one) the vault is dormant: the store runs in demo mode, no secrets are written/read. */
export function isDemoMode(p: Pick<Platform, "secrets">): boolean {
  const kek = p.secrets.kek
  return kek === undefined || kek === ""
}

/** Returns the KEK if the vault is awake, an explicit error if dormant. */
export function requireKek(p: Pick<Platform, "secrets">): Kek {
  const kek = p.secrets.kek
  if (kek === undefined || isDemoMode(p)) {
    throw new SecretError("VAULT_ASLEEP", "missing KEK: vault is asleep (demo mode)")
  }
  return kek
}
