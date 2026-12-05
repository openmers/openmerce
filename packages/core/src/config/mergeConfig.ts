import type { StoreConfig, StoreConfigInput } from "./types"

/**
 * Pure merge of a store's build-time config over the defaults. Only keys the store gives override the
 * defaults; nested objects are merged one level deep and arrays are replaced (never concatenated).
 */
export function mergeConfig(defaults: StoreConfig, config: StoreConfigInput = {}): StoreConfig {
  return {
    builtInApps: config.builtInApps ?? defaults.builtInApps,
    strategies: { ...defaults.strategies, ...config.strategies },
    customFields: { ...defaults.customFields, ...config.customFields },
    images: { ...defaults.images, ...config.images },
  }
}
