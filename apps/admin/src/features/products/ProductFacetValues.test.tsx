import { toast } from "@openmers/ui"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => {
  vi.unstubAllGlobals()
  toast.dismiss()
})

const product = (facetValues: { facetCode: string; code: string }[] = []) => ({
  publicId: "prod_1",
  version: 3,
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
      name: "T-shirt",
      slug: "tshirt",
      description: null,
      seoTitle: null,
      seoDescription: null,
    },
  ],
  options: [],
  variants: [],
  facetValues,
  channels: [],
})

const WRITE = ["products:read", "products:write"]
const UPDATE = () => ({ ok: true, publicId: "prod_1", version: 4 })

async function open(facetValues: { facetCode: string; code: string }[], handlers = {}) {
  const api = mockApi({
    "admin.me": me(WRITE),
    "admin.products.get": () => product(facetValues),
    "admin.products.update": UPDATE,
    ...handlers,
  })
  renderApp("/products/prod_1?embedded=1")
  const user = userEvent.setup()
  await screen.findByLabelText("Title")
  return { api, user }
}

describe("Product facet values", () => {
  it("keeps an attached value this channel does not offer and re-sends it", async () => {
    const { api, user } = await open([{ facetCode: "color", code: "red" }], {
      "admin.facets.list": () => ({
        items: [{ code: "size", private: false, createdAt: 0, updatedAt: 0 }],
        nextCursor: null,
      }),
      "admin.facets.get": () => ({
        code: "size",
        private: false,
        translations: [{ lang: "en", name: "Size" }],
        channelIds: ["chn_main"],
        createdAt: 0,
        updatedAt: 0,
        values: [
          {
            code: "m",
            translations: [{ lang: "en", name: "Medium" }],
            channelIds: ["chn_main"],
            createdAt: 0,
            updatedAt: 0,
          },
        ],
      }),
      "admin.channels.list": () => [
        {
          id: "chn_main",
          code: "main",
          defaultCurrency: "USD",
          defaultLang: "en",
          isDefault: true,
        },
      ],
    })

    expect(await screen.findByRole("checkbox", { name: "red" })).toBeChecked()
    await user.click(await screen.findByRole("checkbox", { name: "Medium" }))
    await user.click(screen.getByRole("button", { name: "Save" }))

    expect(await screen.findByText("Product saved")).toBeInTheDocument()
    const input = api.callsTo("admin.products.update")[0]?.input as { facetValues?: unknown }
    expect(input.facetValues).toEqual([
      { facetCode: "color", code: "red" },
      { facetCode: "size", code: "m" },
    ])
  })

  it("omits facetValues when the selection is unchanged", async () => {
    const { api, user } = await open([])

    await user.click(screen.getByRole("button", { name: "Save" }))

    expect(await screen.findByText("Product saved")).toBeInTheDocument()
    expect(api.callsTo("admin.products.update")[0]?.input).not.toHaveProperty("facetValues")
  })
})
