import type { CustomFieldDefinitions } from "../../config/types"

export class DuplicateCustomField extends Error {
  constructor(
    readonly field: string,
    readonly sources: readonly [string, string],
  ) {
    super(`Custom field "${field}" is defined by both "${sources[0]}" and "${sources[1]}".`)
    this.name = "DuplicateCustomField"
  }
}

export type DefinitionSource = { source: string; definitions: CustomFieldDefinitions }

/** Merges the definitions of one entity; a field name defined twice is a startup error. */
export function mergeDefinitions(sources: readonly DefinitionSource[]): CustomFieldDefinitions {
  const owner = new Map<string, string>()
  const merged: Record<string, CustomFieldDefinitions[string]> = {}
  for (const { source, definitions } of sources) {
    for (const [field, schema] of Object.entries(definitions)) {
      const first = owner.get(field)
      if (first !== undefined) throw new DuplicateCustomField(field, [first, source])
      owner.set(field, source)
      merged[field] = schema
    }
  }
  return merged
}
