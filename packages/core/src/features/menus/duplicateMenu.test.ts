import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { count, menuHarness } from "./__testing__/harness"
import { duplicateMenu } from "./duplicateMenu"
import { getMenu } from "./getMenu"
import { setMenu } from "./setMenu"

describeOnTargets("menu duplicate", (getDb) => {
  it("copies the tree under a free handle in the same channel", async () => {
    const s = await menuHarness(getDb())
    const source = await setMenu(s.ctx, {
      handle: "header",
      title: "Header",
      items: [
        {
          label: "Shop",
          targetType: "url",
          target: "/shop",
          children: [{ label: "Sale", targetType: "url", target: "/sale" }],
        },
        { label: "About", targetType: "page", target: "pg_missing" },
      ],
    })

    const first = await duplicateMenu(s.ctx, { handle: "header" })
    expect(first).toMatchObject({ handle: "header-copy", version: 0 })
    const copy = await getMenu(s.ctx, "header-copy")
    expect(copy?.title).toBe("Header (copy)")
    expect(copy?.items.map((i) => [i.label, i.children.map((c) => c.label)])).toEqual([
      ["Shop", ["Sale"]],
      ["About", []],
    ])

    expect((await duplicateMenu(s.ctx, { handle: "header" })).handle).toBe("header-copy-2")
    expect(await getMenu(s.ctxB, "header-copy")).toBeNull()
    expect(
      count(
        s.db,
        "audit_log",
        `entity_public_id = '${first.publicId}' AND after LIKE '%${source.publicId}%'`,
      ),
    ).toBe(1)
  })

  it("trims a long handle and rejects an unknown menu", async () => {
    const s = await menuHarness(getDb())
    const long = "a".repeat(40)
    await setMenu(s.ctx, { handle: long, title: "Long", items: [] })
    expect((await duplicateMenu(s.ctx, { handle: long })).handle).toBe(`${"a".repeat(35)}-copy`)
    await expect(duplicateMenu(s.ctx, { handle: "missing" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })
})
