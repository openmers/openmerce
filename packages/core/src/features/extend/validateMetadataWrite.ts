export const METADATA_KEY_MAX_BYTES = 2 * 1024
export const METADATA_ENTITY_MAX_BYTES = 16 * 1024

export type MetadataWriteResult = { ok: true } | { ok: false; reason: string }

const size = (value: unknown) => new TextEncoder().encode(JSON.stringify(value) ?? "").length

/** Keys are prefixed with the app id and a dot; an app may only write its own prefix. */
export function validateMetadataWrite(
  appId: string,
  current: Readonly<Record<string, unknown>>,
  writes: Readonly<Record<string, unknown>>,
): MetadataWriteResult {
  const prefix = `${appId}.`
  for (const [key, value] of Object.entries(writes)) {
    if (!key.startsWith(prefix) || key.length === prefix.length) {
      return { ok: false, reason: `Key "${key}" must start with "${prefix}".` }
    }
    if (size(value) > METADATA_KEY_MAX_BYTES) {
      return { ok: false, reason: `Key "${key}" is larger than ${METADATA_KEY_MAX_BYTES} bytes.` }
    }
  }
  if (size({ ...current, ...writes }) > METADATA_ENTITY_MAX_BYTES) {
    return { ok: false, reason: `Metadata is larger than ${METADATA_ENTITY_MAX_BYTES} bytes.` }
  }
  return { ok: true }
}
