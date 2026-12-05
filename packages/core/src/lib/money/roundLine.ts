/**
 * The single line-rounding helper (03-veri-kurallari: amounts are integer minor units and rounding
 * happens once, at line level). Rounds half **away from zero**: 2.5 → 3, -2.5 → -3.
 */
export function roundLine(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError("yuvarlanacak değer sonlu olmalı")
  return value < 0 ? -Math.round(-value) : Math.round(value)
}
