import { CustomerError } from "../types"

export const CUSTOMER_TAG_MAX_LENGTH = 40
/** `11-musteriler`: at most 30 tags per customer. */
export const CUSTOMER_TAG_LIMIT = 30

const TAG_PATTERN = /^[a-z0-9_:-]+$/

/** Trim + lowercase; 1..40 characters limited to `[a-z0-9_-:]`. */
export function normalizeTag(value: string): string {
  const tag = value.trim().toLowerCase()
  if (tag.length < 1 || tag.length > CUSTOMER_TAG_MAX_LENGTH || !TAG_PATTERN.test(tag)) {
    throw new CustomerError(
      "INVALID_INPUT",
      "tag must be 1..40 characters of a-z, 0-9, underscore, hyphen or colon",
    )
  }
  return tag
}
