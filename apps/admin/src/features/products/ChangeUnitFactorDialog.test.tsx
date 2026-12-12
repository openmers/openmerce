import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const variant = {
  publicId: "var_1",
  sku: "BOX-6",
  barcode: null,
  taxCategoryCode: "standard",
  weight: null,
  length: null,
  width: null,
  height: null,
  trackInventory: true,
  allowBackorder: false,
  backorderFloor: null,
  minOrderQty: null,
  orderMultiple: null,
  fulfillmentType: "physical",
  leadTimeDays: null,
  version: 0,
  optionValues: [],
  channels: [],
}

const product = {
  publicId: "prod_1",
  version: 1,
  status: "draft",
  robots: null,
  personalization: null,
  withdrawalExemptKind: null,
  customFields: null,
  metadata: null,
  privateMetadata: null,
  createdAt: 0,
  updatedAt: 0,
  translations: [
    {
      lang: "en",
      name: "Box",
      slug: "box",
      description: null,
      seoTitle: null,
      seoDescription: null,
    },
  ],
  options: [],
  variants: [variant],
  facetValues: [],
  channels: [],
}

describe("ChangeUnitFactorDialog", () => {
  it("shows the server's refusal, then changes the unit factor", async () => {
    let refuse = true
    const api = mockApi({
      "admin.me": me(["products:read", "products:write"]),
      "admin.products.get": () => product,
      "admin.products.variants.changeUnitFactor": () => {
        if (refuse) throw new ApiFail("CONFLICT", 409, "variant has an open reservation or order")
        return { ok: true }
      },
    })
    renderApp("/products/prod_1?embedded=1")
    const user = userEvent.setup()

    await user.click(await screen.findByRole("button", { name: "Change unit factor" }))
    await user.type(screen.getByLabelText("Unit factor"), "6")
    await user.click(screen.getByRole("button", { name: "Change" }))
    expect(
      await screen.findByText(
        "This variant has an open reservation or order, so its unit factor cannot change.",
      ),
    ).toBeInTheDocument()

    refuse = false
    await user.click(screen.getByRole("button", { name: "Change" }))
    await waitFor(() => expect(screen.queryByLabelText("Unit factor")).not.toBeInTheDocument())
    expect(api.callsTo("admin.products.variants.changeUnitFactor")[1]?.input).toEqual({
      variantId: "var_1",
      unitFactor: 6,
    })
  })

  it("is hidden without product write permission", async () => {
    mockApi({
      "admin.me": me(["products:read"]),
      "admin.products.get": () => product,
    })
    renderApp("/products/prod_1?embedded=1")
    expect(await screen.findByRole("cell", { name: "BOX-6" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Change unit factor" })).not.toBeInTheDocument()
  })
})
