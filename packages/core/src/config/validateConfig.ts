import { z } from "zod"
import type { StoreConfig } from "./types"

const isZodSchema = (value: unknown): boolean =>
  typeof value === "object" &&
  value !== null &&
  "safeParse" in value &&
  typeof value.safeParse === "function"

const customFieldDefinitions = z.record(z.string(), z.custom<z.ZodType>(isZodSchema))

const storeConfigSchema = z.strictObject({
  builtInApps: z.array(z.unknown()),
  strategies: z.record(z.string(), z.unknown()),
  customFields: z.partialRecord(
    z.enum([
      "product",
      "variant",
      "collection",
      "customer",
      "company",
      "address",
      "order",
      "orderLine",
      "channel",
      "quote",
    ]),
    customFieldDefinitions,
  ),
  images: z.strictObject({
    widths: z
      .array(z.number().int().positive())
      .min(1)
      .refine(
        (widths) => widths.every((width, index) => index === 0 || width > (widths[index - 1] ?? 0)),
        "widths must be strictly ascending",
      ),
  }),
})

/** Invalid build-time config; `path` names the offending key (for example `images.widths.0`). */
export class StoreConfigError extends Error {
  constructor(
    readonly path: string,
    message: string,
  ) {
    super(message)
    this.name = "StoreConfigError"
  }
}

/**
 * Validates the merged config at startup. An invalid value throws instead of being ignored: a typo in
 * `store.config.ts` must fail the deploy, not silently change behaviour.
 */
export function validateConfig(config: unknown): StoreConfig {
  const result = storeConfigSchema.safeParse(config)
  if (result.success) return result.data

  const issue = result.error.issues[0]
  // `unrecognized_keys` reports the typo in `keys`, not in `path`.
  const keys = (issue as { keys?: unknown } | undefined)?.keys
  const unrecognized = Array.isArray(keys)
    ? keys.find((key): key is string => typeof key === "string")
    : undefined
  const path = unrecognized ?? (issue && issue.path.length > 0 ? issue.path.join(".") : "(root)")
  const detail = issue?.message ?? "invalid value"
  throw new StoreConfigError(path, `invalid store config at "${path}": ${detail}`)
}
