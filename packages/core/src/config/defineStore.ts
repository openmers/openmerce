import type { StoreConfigInput } from "./types"

/**
 * Identity helper for the root `store.config.ts`: it keeps the literal input type for inference and
 * gives the store one typed place to declare build-time behaviour. Merging and validation happen at
 * startup (`mergeConfig` + `validateConfig`), not here.
 */
export function defineStore<const C extends StoreConfigInput>(config: C): C {
  return config
}
