import { describe, expect, it } from "vitest"
import { renderTemplate } from "../template/engine"
import { backInStockType, defaultTemplates } from "./index"

describe("back_in_stock templates", () => {
  it("escapes the product name and omits the link without a url", () => {
    const html = renderTemplate(
      defaultTemplates(backInStockType, "en").html,
      { productName: "<b>Mug</b>" },
      "html",
    )
    expect(html).toContain("&lt;b&gt;Mug&lt;/b&gt;")
    expect(html).not.toContain("<a ")
  })

  it("renders the Turkish link", () => {
    const url = "https://shop.example.com/products/mug"
    const html = renderTemplate(
      defaultTemplates(backInStockType, "tr").html,
      { productName: "Mug", url },
      "html",
    )
    expect(html).toContain(`<a href="${url}">Ürüne gidin</a>`)
  })
})
