import { describe, expect, it } from "vitest"
import { withSetCookies } from "./api"

describe("withSetCookies", () => {
  it("adds new cookies and replaces ones the response overwrote", () => {
    expect(withSetCookies(null, ["om_c=a.b; Path=/; HttpOnly"])).toBe("om_c=a.b")
    expect(withSetCookies("x=1; om_c=old", ["om_c=new=; Path=/"])).toBe("x=1; om_c=new=")
  })
})
