import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { blogHarness } from "./__testing__/harness"
import { createPost } from "./createPost"
import { listPosts } from "./listPosts"

describeOnTargets("post list search", (getDb) => {
  it("matches titles and treats % and _ literally", async () => {
    const s = await blogHarness(getDb())
    const hello = await createPost(s.ctx, { translations: [{ lang: "en", title: "Hello world" }] })
    const sale = await createPost(s.ctx, { translations: [{ lang: "en", title: "50% sale" }] })

    const ids = async (q: string) => (await listPosts(s.ctx, { q })).items.map((i) => i.publicId)
    expect(await ids("WORLD")).toEqual([hello.publicId])
    expect(await ids("50%")).toEqual([sale.publicId])
    expect(await ids("_")).toEqual([])
    expect((await ids("  ")).sort()).toEqual([hello.publicId, sale.publicId].sort())
  })
})
