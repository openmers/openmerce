import { defineStore } from "./packages/core/src/config"

// Build-time config for this store: built-in apps, strategies and custom fields.
// Anything that does not need code belongs in the admin settings, not here.
export default defineStore({
  builtInApps: [],
  strategies: {},
  customFields: {},
})
