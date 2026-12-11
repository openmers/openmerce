import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const variant = {
  publicId: "var_1",
  sku: "EBOOK-1",
  barcode: null,
  taxCategoryCode: "standard",
  weight: null,
  length: null,
  width: null,
  height: null,
  trackInventory: false,
  allowBackorder: false,
  backorderFloor: null,
  minOrderQty: null,
  orderMultiple: null,
  fulfillmentType: "digital",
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
      name: "Ebook",
      slug: "ebook",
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

const file = {
  mediaId: "med_1",
  label: "Guide.pdf",
  version: 1,
  mime: "application/pdf",
  bytes: 2048,
  createdAt: 0,
}

describe("DigitalFiles", () => {
  it("uploads privately, attaches the file and removes it after confirmation", async () => {
    let items: (typeof file)[] = []
    const api = mockApi({
      "admin.me": me(["products:read", "products:write", "media:write"]),
      "admin.products.get": () => product,
      "admin.products.digital.list": () => ({ items }),
      "admin.media.create": () => ({
        id: "med_1",
        uploadUrl: "http://storage.test/private/media/abc.pdf",
        headers: { "content-type": "application/pdf" },
        expiresAt: 1,
      }),
      // the signed PUT goes straight to storage, not through the RPC prefix
      ".private.media.abc.pdf": () => null,
      "admin.media.confirm": () => ({
        id: "med_1",
        status: "ready",
        width: null,
        height: null,
        reason: null,
      }),
      "admin.products.digital.attach": () => {
        items = [file]
        return { ok: true, version: 1 }
      },
      "admin.products.digital.remove": () => {
        items = []
        return { ok: true }
      },
    })
    renderApp("/products/prod_1?embedded=1")
    const user = userEvent.setup()
    expect(await screen.findByText("No file yet; buyers receive nothing.")).toBeInTheDocument()

    const pdf = new File(["%PDF-1.7"], "Guide.pdf", { type: "application/pdf" })
    await user.upload(screen.getByLabelText("File (PDF, ZIP, EPUB or image)"), pdf)
    expect(screen.getByLabelText("Name shown to buyers")).toHaveValue("Guide.pdf")
    await user.click(screen.getByRole("button", { name: "Upload and attach" }))

    expect(await screen.findByRole("cell", { name: "Guide.pdf" })).toBeInTheDocument()
    expect(api.callsTo("admin.media.create")[0]?.input).toMatchObject({ bucket: "private" })
    expect(api.callsTo("admin.products.digital.attach")[0]?.input).toEqual({
      variantId: "var_1",
      mediaId: "med_1",
      label: "Guide.pdf",
    })

    await user.click(screen.getByRole("button", { name: "Remove" }))
    await user.click(await screen.findByRole("button", { name: "Remove" }))
    await waitFor(() =>
      expect(api.callsTo("admin.products.digital.remove")[0]?.input).toEqual({
        variantId: "var_1",
        mediaId: "med_1",
      }),
    )
  })
})
