import { describe, expect, it } from "vitest"
import type { ShopClient } from "./api"
import { loadMenus, type ShopMenuItem, toMenuLinks } from "./menus"

const request = new Request("https://shop.test/")
const item = (label: string, href: string, children: ShopMenuItem[] = []): ShopMenuItem => ({
  label,
  href,
  children,
})

function stubClient(
  menu: (input: {
    handle: string
    lang?: string
  }) => Promise<{ handle: string; items: ShopMenuItem[] }>,
): ShopClient {
  return { catalog: { menu } } as unknown as ShopClient
}

describe("loadMenus", () => {
  it("loads main and footer in parallel from the API", async () => {
    const calls: string[] = []
    const api = stubClient(async ({ handle }) => {
      calls.push(handle)
      return {
        handle,
        items: handle === "main" ? [item("Home", "/")] : [item("Terms", "/pages/terms")],
      }
    })

    expect(await loadMenus(request, "en", api)).toEqual({
      main: [{ label: "Home", href: "/", children: [] }],
      footer: [{ label: "Terms", href: "/pages/terms", children: [] }],
    })
    expect(calls.sort()).toEqual(["footer", "main"])
  })

  it("returns empty menus when any API call fails", async () => {
    const api = stubClient(async () => {
      throw new Error("menu API is down")
    })
    expect(await loadMenus(request, "en", api)).toEqual({ main: [], footer: [] })
  })

  it("keeps empty menus empty", async () => {
    const api = stubClient(async ({ handle }) => ({ handle, items: [] }))
    expect(await loadMenus(request, "en", api)).toEqual({ main: [], footer: [] })
  })
})

describe("toMenuLinks", () => {
  it("keeps http(s) and site-relative hrefs, drops other schemes and protocol-relative", () => {
    const links = toMenuLinks([
      item("Home", "/"),
      item("Shop", "/products"),
      item("Docs", "https://docs.example.com/guide"),
      item("Script", "javascript:alert(1)"),
      item("Mail", "mailto:hi@example.com"),
      item("Evil", "//evil.example.com"),
    ])
    expect(links.map((link) => link.href)).toEqual([
      "/",
      "/products",
      "https://docs.example.com/guide",
    ])
  })

  it("caps rendering at two levels", () => {
    const links = toMenuLinks([
      item("Top", "/top", [item("Child", "/child", [item("Grandchild", "/grandchild")])]),
    ])
    expect(links[0]?.children).toEqual([{ label: "Child", href: "/child", children: [] }])
  })
})
