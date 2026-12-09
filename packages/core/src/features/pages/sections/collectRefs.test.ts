import { expect, it } from "vitest"
import { collectRefs } from "./collectRefs"

it("collects unique refs from nested settings", () => {
  const refs = collectRefs([
    { type: "hero", settings: { cta: { kind: "page", id: "p1" } } },
    {
      type: "grid",
      settings: {
        items: [
          { kind: "product", id: "a" },
          { kind: "product", id: "a" },
          { kind: "collection", id: "c" },
        ],
      },
    },
    { type: "text", settings: { kind: "other", id: "x", body: "hi" } },
  ])
  expect(refs).toEqual([
    { kind: "page", id: "p1" },
    { kind: "product", id: "a" },
    { kind: "collection", id: "c" },
  ])
})
