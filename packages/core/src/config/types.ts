import type { z } from "zod"

/** Entities that may carry custom fields (`04-genisletme/04-ozel-alanlar-ve-metadata.md` §1). */
export type CustomFieldEntity =
  | "product"
  | "variant"
  | "collection"
  | "customer"
  | "company"
  | "address"
  | "order"
  | "orderLine"
  | "channel"
  | "quote"

/** One entity's `field name -> Zod schema`; the write path validates with these schemas. */
export type CustomFieldDefinitions = Readonly<Record<string, z.ZodType>>

export type CustomFields = Readonly<Partial<Record<CustomFieldEntity, CustomFieldDefinitions>>>

export type StoreImages = {
  /** Width ladder generated on upload; replaces the default array, never appends to it. */
  readonly widths: readonly number[]
}

/**
 * Build-time configuration (`07-yapilandirma.md`): everything that needs code and therefore a deploy.
 * Runtime settings (store name, payment methods, ...) live in the `settings` table instead.
 */
export type StoreConfig = {
  /** In-process modules compiled into the build (`04-genisletme/02-built-in-apps.md`). */
  readonly builtInApps: readonly unknown[]
  /** One implementation per strategy point; the strategy registry validates each entry at startup. */
  readonly strategies: Readonly<Record<string, unknown>>
  readonly customFields: CustomFields
  readonly images: StoreImages
}

/** What a store's `store.config.ts` may write: every key is optional and overrides the defaults. */
export type StoreConfigInput = {
  readonly builtInApps?: readonly unknown[]
  readonly strategies?: Readonly<Record<string, unknown>>
  readonly customFields?: CustomFields
  readonly images?: {
    readonly widths?: readonly number[]
  }
}
