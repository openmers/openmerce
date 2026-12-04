/**
 * Country tax presets shared by setup and the admin "Apply preset" action. Rates are starting
 * values reviewed at `TAX_PRESETS_REVIEWED`; the merchant is responsible for checking them.
 * Countries with regional sales tax (US, CA, IN, BR) are intentionally absent.
 *
 * Values are basis points (20% = 2000) for the four fixed category codes, in this order:
 * standard, reduced, reduced_low, super_reduced. A missing code means the country has no rate
 * for that category.
 */
export const TAX_PRESET_CODES = ["standard", "reduced", "reduced_low", "super_reduced"] as const

export type TaxPresetCode = (typeof TAX_PRESET_CODES)[number]

export const TAX_PRESET_CATEGORY_NAMES: Record<TaxPresetCode, string> = {
  standard: "Standard",
  reduced: "Reduced",
  reduced_low: "Reduced (low)",
  super_reduced: "Super reduced",
}

export type TaxPreset = {
  pricesIncludeTax: boolean
  rates: Partial<Record<TaxPresetCode, number>>
}

/** Last review month of the starting values below (`YYYY-MM`). */
export const TAX_PRESETS_REVIEWED = "2026-12"

export const TAX_PRESETS: Record<string, TaxPreset> = {
  AT: { pricesIncludeTax: true, rates: { standard: 2000, reduced: 1000 } },
  BE: { pricesIncludeTax: true, rates: { standard: 2100, reduced: 1200, reduced_low: 600 } },
  BG: { pricesIncludeTax: true, rates: { standard: 2000, reduced: 900 } },
  HR: { pricesIncludeTax: true, rates: { standard: 2500, reduced: 1300, reduced_low: 500 } },
  CY: { pricesIncludeTax: true, rates: { standard: 1900, reduced: 900, reduced_low: 500 } },
  CZ: { pricesIncludeTax: true, rates: { standard: 2100, reduced: 1200 } },
  DK: { pricesIncludeTax: true, rates: { standard: 2500 } },
  EE: { pricesIncludeTax: true, rates: { standard: 2400, reduced: 1300, reduced_low: 900 } },
  FI: { pricesIncludeTax: true, rates: { standard: 2550, reduced: 1400, reduced_low: 1000 } },
  FR: {
    pricesIncludeTax: true,
    rates: { standard: 2000, reduced: 1000, reduced_low: 550, super_reduced: 210 },
  },
  DE: { pricesIncludeTax: true, rates: { standard: 1900, reduced: 700 } },
  GR: { pricesIncludeTax: true, rates: { standard: 2400, reduced: 1300, reduced_low: 600 } },
  HU: { pricesIncludeTax: true, rates: { standard: 2700, reduced: 1800, reduced_low: 500 } },
  IE: {
    pricesIncludeTax: true,
    rates: { standard: 2300, reduced: 1350, reduced_low: 900, super_reduced: 480 },
  },
  IT: {
    pricesIncludeTax: true,
    rates: { standard: 2200, reduced: 1000, reduced_low: 500, super_reduced: 400 },
  },
  LV: { pricesIncludeTax: true, rates: { standard: 2100, reduced: 1200, reduced_low: 500 } },
  LT: { pricesIncludeTax: true, rates: { standard: 2100, reduced: 900, reduced_low: 500 } },
  LU: { pricesIncludeTax: true, rates: { standard: 1700, reduced: 800, super_reduced: 300 } },
  MT: { pricesIncludeTax: true, rates: { standard: 1800, reduced: 700, reduced_low: 500 } },
  NL: { pricesIncludeTax: true, rates: { standard: 2100, reduced: 900 } },
  PL: { pricesIncludeTax: true, rates: { standard: 2300, reduced: 800, reduced_low: 500 } },
  PT: { pricesIncludeTax: true, rates: { standard: 2300, reduced: 1300, reduced_low: 600 } },
  RO: { pricesIncludeTax: true, rates: { standard: 2100, reduced: 1100 } },
  SK: { pricesIncludeTax: true, rates: { standard: 2300, reduced: 1900, reduced_low: 500 } },
  SI: { pricesIncludeTax: true, rates: { standard: 2200, reduced: 950, reduced_low: 500 } },
  ES: { pricesIncludeTax: true, rates: { standard: 2100, reduced: 1000, super_reduced: 400 } },
  SE: { pricesIncludeTax: true, rates: { standard: 2500, reduced: 1200, reduced_low: 600 } },
  GB: { pricesIncludeTax: true, rates: { standard: 2000, reduced: 500 } },
  NO: { pricesIncludeTax: true, rates: { standard: 2500, reduced: 1500, reduced_low: 1200 } },
  CH: { pricesIncludeTax: true, rates: { standard: 810, reduced: 260 } },
  IS: { pricesIncludeTax: true, rates: { standard: 2400, reduced: 1100 } },
  TR: { pricesIncludeTax: true, rates: { standard: 2000, reduced: 1000, super_reduced: 100 } },
  AU: { pricesIncludeTax: true, rates: { standard: 1000 } },
  NZ: { pricesIncludeTax: true, rates: { standard: 1500 } },
  JP: { pricesIncludeTax: true, rates: { standard: 1000, reduced: 800 } },
  SG: { pricesIncludeTax: true, rates: { standard: 900 } },
  AE: { pricesIncludeTax: true, rates: { standard: 500 } },
  SA: { pricesIncludeTax: true, rates: { standard: 1500 } },
  ZA: { pricesIncludeTax: true, rates: { standard: 1500 } },
  KR: { pricesIncludeTax: true, rates: { standard: 1000 } },
  MX: { pricesIncludeTax: true, rates: { standard: 1600 } },
  IL: { pricesIncludeTax: true, rates: { standard: 1800 } },
}
