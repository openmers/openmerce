import type { AmendmentFacts, LineFacts, VariantFacts } from "../amendmentFacts"
import { evaluateAmendment } from "../amendmentPlan"
import type { AmendmentLineDiff, AmendmentPreview } from "../types"

// Pure fixtures for evaluateAmendment: one stored line `itm_a` (variant 10, 2 reserved at
// location 1, 5 sellable) and one addable variant `var_new` (id 20, 1 sellable at 1, 10 at 2).

const LINE: LineFacts = {
  variantId: 10,
  locationId: 1,
  unitFactor: 1,
  baseVariantId: null,
  taxRows: 1,
  fulfillmentRows: 0,
  entitlementRows: 0,
}

const NEW_VARIANT: VariantFacts = {
  id: 20,
  trackInventory: true,
  unitFactor: 1,
  baseVariantId: null,
}

export function facts(
  patch: Partial<AmendmentFacts> = {},
  line: Partial<LineFacts> = {},
  variant: Partial<VariantFacts> = {},
): AmendmentFacts {
  return {
    orderId: 1,
    version: 1,
    totalGross: 1000,
    replayed: false,
    stockException: false,
    reservationId: 7,
    allocation: [{ variantId: 10, locationId: 1, quantity: 2 }],
    heldByOrder: false,
    adjustments: 0,
    held: 0,
    lines: new Map([["itm_a", { ...LINE, ...line }]]),
    variants: new Map([["var_new", { ...NEW_VARIANT, ...variant }]]),
    locations: [
      { variantId: 10, locationId: 1, sellable: 5 },
      { variantId: 20, locationId: 1, sellable: 1 },
      { variantId: 20, locationId: 2, sellable: 10 },
    ],
    ...patch,
  }
}

const prices = (quantity: number) => ({ quantity, unitPriceNet: 100, unitPriceGross: 100 })

/** A stored-line diff; `after` 0 means removed. */
export function changed(
  before: number,
  after: number,
  lineId: string | null = "itm_a",
): AmendmentLineDiff {
  const change =
    after === 0
      ? "removed"
      : after > before
        ? "increased"
        : after < before
          ? "decreased"
          : "unchanged"
  return {
    lineId,
    variantId: "var_a",
    name: "A",
    sku: null,
    change,
    before: prices(before),
    after: after === 0 ? null : prices(after),
    beforeAmount: null,
    afterAmount: null,
  }
}

export function added(quantity: number, variantId = "var_new"): AmendmentLineDiff {
  return {
    lineId: null,
    variantId,
    name: "New",
    sku: null,
    change: "added",
    before: null,
    after: prices(quantity),
    beforeAmount: null,
    afterAmount: null,
  }
}

export function preview(
  lines: AmendmentLineDiff[],
  beforeGross = 1000,
  afterGross = 1000,
): AmendmentPreview {
  return {
    currency: "USD",
    state: "placed",
    lines,
    totals: {
      before: { net: beforeGross, tax: 0, gross: beforeGross },
      after: { net: afterGross, tax: 0, gross: afterGross },
    },
    stockDelta: [],
    blockers: [],
  }
}

export const codes = (f: AmendmentFacts, p: AmendmentPreview) =>
  evaluateAmendment(f, p).blockers.map((b) => b.code)
