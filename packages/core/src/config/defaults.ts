import { SIZE_LADDER } from "../features/media/images/sizeLadder"
import { DEFAULT_ORDER_NUMBER, type OrderNumberFormat } from "../features/orders/number/orderNumber"
import type { StoreConfig } from "./types"

/** Fallback currency when a channel does not pick one (same value `createDefaultChannel` uses). */
export const DEFAULT_CURRENCY = "USD"

/** Upload ladder from `12-medya.md`: fixed widths, WebP, generated once per upload. */
export const DEFAULT_IMAGE_WIDTHS: readonly number[] = Object.freeze([...SIZE_LADDER])

/** Order number format from `07-siparis.md` §6: yearly sequence, `2026-000001`. */
export const DEFAULT_ORDER_NUMBER_FORMAT: OrderNumberFormat = Object.freeze({
  ...DEFAULT_ORDER_NUMBER,
})

/** Market-neutral baseline; a store overrides only the keys it changes. */
export const STORE_DEFAULTS: StoreConfig = Object.freeze({
  builtInApps: Object.freeze([]),
  strategies: Object.freeze({}),
  customFields: Object.freeze({}),
  images: Object.freeze({ widths: DEFAULT_IMAGE_WIDTHS }),
})
