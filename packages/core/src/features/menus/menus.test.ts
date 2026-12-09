import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { count, menuHarness, seedTarget } from "./__testing__/harness"
import { deleteMenu } from "./deleteMenu"
import { getMenu } from "./getMenu"
import { listMenus } from "./listMenus"
import { setMenu } from "./setMenu"
import type { MenuItemInput } from "./types"
import { MenuError } from "./types"

const url = (target: string): MenuItemInput => ({ label: "Link", targetType: "url", target })

describeOnTargets("menu admin", (getDb) => {
  it("builds an ordered tree and flags broken targets without dropping them", async () => {
    const s = await menuHarness(getDb())
    seedTarget(s.db, "collections", "col_live")
    seedTarget(s.db, "products", "prd_live")
    seedTarget(s.db, "products", "prd_deleted", 1)
    seedTarget(s.db, "pages", "pg_live")
    seedTarget(s.db, "posts", "post_live")

    const created = await setMenu(s.ctx, {
      handle: " header ",
      title: "Header",
      items: [
        { label: "  Home  ", targetType: "url", target: "/" },
        {
          label: "Shop",
          targetType: "collection",
          target: "col_live",
          children: [
            { label: "Product", targetType: "product", target: "prd_live" },
            { label: "Gone", targetType: "product", target: "prd_deleted" },
          ],
        },
        { label: "About", targetType: "page", target: "pg_missing" },
        { label: "Blog", targetType: "post", target: "post_live" },
      ],
    })
    expect(created.publicId).toMatch(/^mnu_/)

    const menu = await getMenu(s.ctx, "header")
    expect(menu?.items.map((item) => item.label)).toEqual(["Home", "Shop", "About", "Blog"])
    expect(menu?.items[0]?.label).toBe("Home")
    expect(menu?.items[0]?.broken).toBe(false)
    expect(menu?.items[1]?.children.map((item) => item.position)).toEqual([0, 1])
    expect(menu?.items[1]?.children[0]?.broken).toBe(false)
    expect(menu?.items[1]?.children[1]?.broken).toBe(true)
    expect(menu?.items[2]?.broken).toBe(true)
    expect(menu?.items[3]?.broken).toBe(false)
  })

  it("rejects depth, count, label and unsafe URL inputs", async () => {
    const s = await menuHarness(getDb())
    const deep: MenuItemInput = {
      label: "1",
      targetType: "url",
      target: "/",
      children: [
        {
          label: "2",
          targetType: "url",
          target: "/",
          children: [{ label: "3", targetType: "url", target: "/", children: [url("/")] }],
        },
      ],
    }
    await expect(setMenu(s.ctx, { handle: "deep", title: "Deep", items: [deep] })).rejects.toThrow(
      /depth/,
    )

    const many = Array.from({ length: 101 }, () => url("/"))
    await expect(setMenu(s.ctx, { handle: "many", title: "Many", items: many })).rejects.toThrow(
      /more than 100/,
    )

    const longLabel = { label: "x".repeat(121), targetType: "url" as const, target: "/" }
    await expect(
      setMenu(s.ctx, { handle: "label", title: "Label", items: [longLabel] }),
    ).rejects.toThrow(/label/)

    for (const target of ["javascript:alert(1)", "ftp://x", "//evil.test", "mailto:a@b.test"]) {
      await expect(
        setMenu(s.ctx, { handle: "bad", title: "Bad", items: [url(target)] }),
      ).rejects.toBeInstanceOf(MenuError)
    }

    await setMenu(s.ctx, {
      handle: "ok",
      title: "Ok",
      items: [url("/about"), url("https://example.test")],
    })
    expect((await getMenu(s.ctx, "ok"))?.items).toHaveLength(2)
  })

  it("replaces atomically, enforces versions and isolates channels", async () => {
    const s = await menuHarness(getDb())
    const first = await setMenu(s.ctx, {
      handle: "header",
      title: "Header",
      items: [url("/"), url("/about")],
    })
    expect(first.version).toBe(0)

    const replaced = await setMenu(s.ctx, {
      handle: "header",
      version: 0,
      title: "Header 2",
      items: [url("/"), url("/shop"), url("/blog")],
    })
    expect(replaced).toMatchObject({ publicId: first.publicId, version: 1 })
    expect(count(s.db, "menu_items")).toBe(3)
    expect((await getMenu(s.ctx, "header"))?.title).toBe("Header 2")

    await expect(
      setMenu(s.ctx, { handle: "header", version: 0, title: "Stale", items: [url("/stale")] }),
    ).rejects.toThrow(/another request/)
    expect(count(s.db, "menu_items")).toBe(3)
    expect((await getMenu(s.ctx, "header"))?.title).toBe("Header 2")

    const listed = await listMenus(s.ctx)
    expect(listed.items.map((item) => item.handle)).toEqual(["header"])
    expect((await listMenus(s.ctxB)).items).toEqual([])
    expect(await getMenu(s.ctxB, "header")).toBeNull()

    const other = await setMenu(s.ctxB, {
      handle: "header",
      title: "Second channel",
      items: [url("/")],
    })
    expect(other.publicId).not.toBe(first.publicId)
    expect((await listMenus(s.ctxB)).items).toHaveLength(1)

    expect(await deleteMenu(s.ctx, "header")).toEqual({ publicId: first.publicId })
    expect(await getMenu(s.ctx, "header")).toBeNull()
    expect((await getMenu(s.ctxB, "header"))?.title).toBe("Second channel")
    await expect(deleteMenu(s.ctx, "header")).rejects.toThrow(/not found/)
  })
})
