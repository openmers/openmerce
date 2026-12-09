import { expect, it } from "vitest"
import { deprecationHeaders } from "./deprecations"

it("returns headers only for listed paths", () => {
  const list = [{ path: "/shop/old", sunset: "2027-01-01T00:00:00Z", note: "use /shop/new" }]
  expect(deprecationHeaders("/shop/old", list)).toEqual({
    Deprecation: "true",
    Sunset: "Fri, 01 Jan 2027 00:00:00 GMT",
  })
  expect(deprecationHeaders("/shop/new", list)).toBeNull()
})
