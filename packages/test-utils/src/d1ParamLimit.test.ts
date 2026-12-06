import { describe, expect, it } from "vitest"
import { TEST_D1_MAX_PARAMS, withD1ParamLimit } from "./d1ParamLimit"
import { openTestDb } from "./sqlite"

const placeholders = (n: number) => Array.from({ length: n }, () => "?").join(", ")

describe("withD1ParamLimit", () => {
  it("allows a statement at the limit and rejects one parameter more", () => {
    const db = withD1ParamLimit(openTestDb())
    try {
      const params = Array.from({ length: TEST_D1_MAX_PARAMS }, (_, i) => i)
      expect(() =>
        db.prepare(`SELECT 1 WHERE 1 IN (${placeholders(params.length)})`).all(...params),
      ).not.toThrow()
      expect(() =>
        db.prepare(`SELECT 1 WHERE 1 IN (${placeholders(params.length + 1)})`).all(...params, 0),
      ).toThrow(/too many SQL variables/)
    } finally {
      db.close()
    }
  })
})
