const IDENT = /^[a-z][a-z0-9_]*$/

/** CREATE INDEX statements for `index: true` custom fields of one entity table (JSON column `custom_fields`). */
export function indexMigrations(table: string, fields: readonly string[]): string[] {
  if (!IDENT.test(table)) throw new Error(`Invalid table name "${table}".`)
  return [...fields].sort().map((field) => {
    if (!IDENT.test(field)) throw new Error(`Invalid custom field name "${field}".`)
    return `CREATE INDEX IF NOT EXISTS idx_${table}_cf_${field} ON ${table} (json_extract(custom_fields, '$.${field}'));`
  })
}
