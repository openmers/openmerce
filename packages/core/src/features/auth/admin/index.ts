export { getAdmin, listAdmins } from "./adminQueries"
export { type AssignmentInput, assignRole, resolveGrants, unassignRole } from "./assignments"
export { canGrant, heldIn, roleGrants } from "./escalation"
export { getRole, listRoles } from "./roleQueries"
export {
  type CreateRoleInput,
  createRole,
  deleteRole,
  type RolePatch,
  updateRole,
} from "./roleWrites"
export { setAdminStatus } from "./setAdminStatus"
export { setRolePermissions } from "./setRolePermissions"
export {
  type AdminAccessCtx,
  AdminAccessError,
  type AdminAccessErrorCode,
  type AdminAssignment,
  type AdminItem,
  type AssignmentRef,
  type ResolvedGrant,
  type RoleItem,
} from "./types"
