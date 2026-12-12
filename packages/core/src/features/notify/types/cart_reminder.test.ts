import { describe, expect, it } from "vitest"
import { renderTemplate } from "../template/engine"
import { cartReminderType, defaultTemplates } from "./index"

describe("cart_reminder templates", () => {
  const data = { customerName: "Ada", lines: [{ name: "<b>Mug</b>", quantity: 2 }] }

  it("escapes item names and omits the link without a url", () => {
    const html = renderTemplate(defaultTemplates(cartReminderType, "en").html, data, "html")
    expect(html).toContain("&lt;b&gt;Mug&lt;/b&gt; &times; 2")
    expect(html).not.toContain("<a ")
  })

  it("renders the Turkish link", () => {
    const url = "https://shop.example.com/cart"
    const html = renderTemplate(
      defaultTemplates(cartReminderType, "tr").html,
      { ...data, url },
      "html",
    )
    expect(html).toContain(`<a href="${url}">Sepetinize gidin</a>`)
  })
})
