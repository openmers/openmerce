export { type ApplyTaxPresetResult, applyTaxPreset } from "./applyTaxPreset"
export { allocateOrderDiscount } from "./calc/allocateOrderDiscount"
export { type Split, type SplitInput, splitGrossNet, splitLines } from "./calc/splitGrossNet"
export {
  DEFAULT_EXTERNAL_TAX_TIMEOUT_MS,
  type ExternalTaxAmount,
  type ExternalTaxInput,
  type ExternalTaxLine,
  type ExternalTaxPort,
  type ExternalTaxQuote,
  type QuoteWithFallbackOptions,
  quoteWithFallback,
  type TaxQuoteResult,
  type TaxQuoteSource,
} from "./hooks/externalTaxPort"
export {
  type ExternalTaxSettingCtx,
  externalTaxEnabled,
  setExternalTaxEnabled,
  TAX_EXTERNAL_ENABLED_KEY,
} from "./hooks/externalTaxSetting"
export {
  TAX_PRESET_CATEGORY_NAMES,
  TAX_PRESET_CODES,
  TAX_PRESETS,
  TAX_PRESETS_REVIEWED,
  type TaxPreset,
  type TaxPresetCode,
} from "./presetData"
export {
  pricesIncludeTaxDefault,
  seedTaxPreset,
  type TaxPresetCategory,
  taxPreset,
  taxPresetCountries,
} from "./presets"
export { loadTaxConfig } from "./queries/loadTaxConfig"
export { createTaxRegistry, type TaxRegistry, type TaxSnapshot } from "./registry/taxRegistry"
export { type SetTaxRateInput, type SetTaxRateResult, setTaxRate } from "./setTaxRate"
export { type TaxLineInput, type TaxLineRate, taxLine } from "./strategies/taxLine"
export { type TaxZoneInput, taxZone, zoneMatch } from "./strategies/taxZone"
export {
  type Address,
  type TaxCategory,
  type TaxConfig,
  TaxError,
  type TaxErrorCode,
  type TaxRate,
  type Zone,
  type ZoneMember,
} from "./types"
