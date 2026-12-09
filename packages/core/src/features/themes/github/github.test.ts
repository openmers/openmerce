import { expect, it } from "vitest"
import { parsePush } from "./parsePush"
import { verifyGithubSignature } from "./verifySignature"

it("verifies the signature", async () => {
  const sig = "sha256=d553678d375f8f657d157aab67bf64413db79edd0540aba5009cd56dda454c57"
  expect(await verifyGithubSignature("s3", "body", sig)).toBe(true)
  expect(await verifyGithubSignature("s3", "body2", sig)).toBe(false)
  expect(await verifyGithubSignature("s3", "body", "sha256=zz")).toBe(false)
  expect(await verifyGithubSignature("s3", "body", null)).toBe(false)
})

it("parses a push", () => {
  expect(
    parsePush({
      ref: "refs/heads/main",
      after: "abc",
      repository: { full_name: "o/r" },
      installation: { id: 7 },
    }),
  ).toEqual({
    ref: "refs/heads/main",
    after: "abc",
    repository: "o/r",
    installation: 7,
  })
  expect(parsePush({ ref: 1 })).toBeNull()
  expect(parsePush(null)).toBeNull()
})
