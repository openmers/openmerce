/** Permission keys for a custom resource: `<resource>:read|write|delete`. */
export function crudPermissions(resource: string): string[] {
  if (!/^[a-z][a-z0-9_]*$/.test(resource)) throw new Error(`Invalid resource name "${resource}".`)
  return ["read", "write", "delete"].map((action) => `${resource}:${action}`)
}
