import { type AdminAccess, Procedure } from "./procedure"

export type { AdminAccess } from "./procedure"

/**
 * The Admin contract starts only with this; an Admin procedure without access stays closed on the server
 * (`requirePermission` 403) and `admin-access.test.ts` breaks if it finds an endpoint without it in the contract.
 */
export function adminProcedure(access: AdminAccess) {
  return new Procedure(access, undefined, undefined, undefined)
}

/** The procedure's access declaration; `undefined` if missing (treat as closed). */
export function getAdminAccess(procedure: { access?: AdminAccess }): AdminAccess | undefined {
  return procedure.access
}
