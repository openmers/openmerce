import { describe, expect, it } from "vitest"
import type { ExternalTaxInput, ExternalTaxPort } from "../../tax"
import type { CartData, CartLineData } from "../queries/cartData"
import { calculate } from "./calculate"
import { calculateWithExternalTax } from "./externalTax"
import type { CalcConfig } from "./types"

function line(id: number): CartLineData {
  return {
    id,
    variantId: id,
    variantPublicId: `var_${id}`,
    name: `Product ${id}`,
    sku: `SKU-${id}`,
    productId: id,
    quantity: 1,
    lineKey: "",
    personalization: null,
    customFields: null,
    productPersonalization: null,
    variantPersonalization: null,
    taxCategoryId: 1,
    physical: true,
    trackInventory: true,
    weight: 500,
    length: null,
    width: null,
    height: null,
  }
}

function data(includesTax: boolean, country: string | null = "DE"): CartData {
  const price = (variantId: number, amount: number) => ({
    variantId,
    priceList: "prl_USD",
    type: "base" as const,
    priority: 0,
    startsAt: null,
    endsAt: null,
    status: "active" as const,
    includesTax,
    minQty: 1,
    amount,
    compareAtAmount: null,
    currency: "USD",
  })
  return {
    cart: {
      id: 1,
      publicId: "cart_1",
      channelId: 1,
      customerId: null,
      companyId: null,
      status: "active",
      currency: "USD",
      shippingAddress: country ? { country_code: country } : null,
      billingAddress: null,
      shippingMethodId: 7,
      couponCodes: [],
      email: null,
      version: 0,
    },
    lines: [line(1), line(2)],
    prices: [price(1, 5000), price(2, 3333)],
    stock: [],
    promoData: {},
  }
}

const config: CalcConfig = {
  channel: { id: 1, defaultTaxZoneId: null, pricesIncludeTax: false },
  promotions: [],
  shippingMethods: [
    {
      id: 7,
      publicId: "shm_7",
      name: "Flat",
      zoneId: null,
      checkerCode: null,
      checkerArgs: null,
      calculatorCode: "flat",
      calculatorArgs: { amount: 500 },
      taxCategoryId: 1,
      pickupLocationId: null,
      channelIds: [1],
    },
  ],
  tax: {
    zones: [{ id: 1, publicId: "zon_1", name: "DE", members: [{ country: "DE", region: null }] }],
    categories: [{ id: 1, code: "standard", name: "Standard" }],
    rates: [
      {
        id: 1,
        publicId: "txr_1",
        zoneId: 1,
        taxCategoryId: 1,
        customerGroupId: null,
        rateBp: 1900,
      },
    ],
  },
  now: 1_700_000_000_000,
}

/** Flat 10% of each sent amount, recording what was sent. */
function tenPercentPort(sent: ExternalTaxInput[] = []): ExternalTaxPort {
  return {
    async quote(input) {
      sent.push(input)
      return {
        ok: true,
        taxes: input.lines.map((l) => ({ id: l.id, tax: Math.round(l.amount / 10) })),
      }
    },
  }
}

const neverSettles: ExternalTaxPort = { quote: () => new Promise(() => {}) }
const immediate = (fn: () => void) => {
  fn()
  return () => {}
}

describe("calculateWithExternalTax", () => {
  it("without a port equals calculate, source internal", async () => {
    const d = data(false)
    expect(await calculateWithExternalTax(d, config, undefined)).toEqual({
      ...calculate(d, config),
      taxSource: "internal",
    })
  })

  it("external replaces line tax on net prices; shipping tax stays internal", async () => {
    const sent: ExternalTaxInput[] = []
    const t = await calculateWithExternalTax(data(false), config, tenPercentPort(sent))
    expect(t.taxSource).toBe("external")
    expect(sent[0]).toMatchObject({
      address: { country: "DE" },
      currency: "USD",
      lines: [
        { amount: 5000, category: "standard" },
        { amount: 3333, category: "standard" },
      ],
    })
    expect(t.lines.map((l) => [l.net, l.tax, l.gross])).toEqual([
      [5000, 500, 5500],
      [3333, 333, 3666],
    ])
    expect(t.shipping).toMatchObject({ net: 500, tax: 95, gross: 595 })
    expect([t.net, t.tax, t.gross]).toEqual([8833, 928, 9761])
    expect(t.net + t.tax).toBe(t.gross)
  })

  it("external on tax-inclusive lines keeps gross and moves net", async () => {
    const t = await calculateWithExternalTax(data(true), config, tenPercentPort())
    expect(t.taxSource).toBe("external")
    expect(t.lines.map((l) => [l.net, l.tax, l.gross])).toEqual([
      [4500, 500, 5000],
      [3000, 333, 3333],
    ])
    expect(t.gross).toBe(5000 + 3333 + t.shipping.gross)
  })

  it("timeout falls back to exactly the internal totals", async () => {
    for (const includesTax of [false, true]) {
      const d = data(includesTax)
      const t = await calculateWithExternalTax(d, config, neverSettles, { setTimer: immediate })
      expect(t).toEqual({ ...calculate(d, config), taxSource: "fallback" })
    }
  })

  it("failed, refused or invalid quotes fall back to the internal totals", async () => {
    const d = data(true)
    const internal = { ...calculate(d, config), taxSource: "fallback" }
    const ports: ExternalTaxPort[] = [
      { quote: async () => Promise.reject(new Error("down")) },
      { quote: async () => ({ ok: false, reason: "no" }) },
      { quote: async () => ({ ok: true, taxes: [] }) },
      {
        quote: async (input) => ({
          ok: true,
          taxes: input.lines.map((l) => ({ id: l.id, tax: 0.5 })),
        }),
      },
      {
        quote: async (input) => ({
          ok: true,
          taxes: input.lines.map((l) => ({ id: l.id, tax: l.amount + 1 })),
        }),
      },
    ]
    for (const port of ports)
      expect(await calculateWithExternalTax(d, config, port)).toEqual(internal)
  })

  it("no shipping address stays internal without calling the port", async () => {
    const sent: ExternalTaxInput[] = []
    const t = await calculateWithExternalTax(data(false, null), config, tenPercentPort(sent))
    expect(t.taxSource).toBe("internal")
    expect(sent).toEqual([])
  })

  it("records the rate the external quote reports", async () => {
    const port: ExternalTaxPort = {
      quote: async (input) => ({
        ok: true,
        taxes: input.lines.map((l) => ({ id: l.id, tax: 500, rateBp: 1234 })),
      }),
    }
    const t = await calculateWithExternalTax(data(false), config, port)
    expect(t.lines.map((l) => l.rateBp)).toEqual([1234, 1234])
  })

  it("derives the rate from tax over net when the quote reports none", async () => {
    const exclusive = await calculateWithExternalTax(data(false), config, tenPercentPort())
    expect(exclusive.lines.map((l) => [l.tax, l.net, l.rateBp])).toEqual([
      [500, 5000, 1000],
      [333, 3333, 999],
    ])
    const inclusive = await calculateWithExternalTax(data(true), config, tenPercentPort())
    expect(inclusive.lines.map((l) => [l.tax, l.net, l.rateBp])).toEqual([
      [500, 4500, 1111],
      [333, 3000, 1110],
    ])
  })
})
