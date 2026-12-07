import type { ShippingMethodDetail, ShippingMethodListItem } from "./types"

type Json = Record<string, unknown>

/** Row shape selected by `getShippingMethod`/`listShippingMethods` (references already public). */
export type ShippingMethodRow = {
  publicId: string
  name: string
  zonePublicId: string | null
  checkerCode: string | null
  checkerArgs: Json | null
  calculatorCode: string
  calculatorArgs: Json
  taxCategoryCode: string
  pickupPublicId: string | null
  createdAt: number
  updatedAt: number
}

export function toShippingMethodListItem(row: ShippingMethodRow): ShippingMethodListItem {
  return {
    publicId: row.publicId,
    name: row.name,
    zoneId: row.zonePublicId,
    checkerCode: row.checkerCode,
    checkerArgs: row.checkerArgs,
    calculatorCode: row.calculatorCode,
    calculatorArgs: row.calculatorArgs,
    taxCategoryCode: row.taxCategoryCode,
    pickupLocationId: row.pickupPublicId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function toShippingMethodDetail(
  row: ShippingMethodRow,
  channelIds: string[],
): ShippingMethodDetail {
  return { ...toShippingMethodListItem(row), channelIds }
}
