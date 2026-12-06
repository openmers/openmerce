import { DomainError, registerDomainStatus } from "../../../errors"

/** Codes a policy compile or a scoped query can fail with; both are programmer/admin mistakes. */
export type AccessPolicyErrorCode =
  | "UNKNOWN_RESOURCE"
  | "UNKNOWN_FIELD"
  | "UNKNOWN_OPERATOR"
  | "INVALID_VALUE"
  | "SCOPE_REQUIRED"
  | "SCOPE_MISMATCH"

const ACCESS_POLICY_STATUS = {
  // expected admin input error: the policy is rejected, nothing is written
  UNKNOWN_RESOURCE: 400,
  UNKNOWN_FIELD: 400,
  UNKNOWN_OPERATOR: 400,
  INVALID_VALUE: 400,
  // a query tried to run without a scope, or with another resource's scope: never retried
  SCOPE_REQUIRED: 500,
  SCOPE_MISMATCH: 500,
} as const satisfies Record<AccessPolicyErrorCode, number>
registerDomainStatus(ACCESS_POLICY_STATUS)

export class AccessPolicyError extends DomainError<AccessPolicyErrorCode> {
  constructor(
    readonly code: AccessPolicyErrorCode,
    message: string,
    data?: Record<string, unknown>,
  ) {
    super(message, ACCESS_POLICY_STATUS[code], data)
  }
}
