import { expect, it } from "vitest"
import { redactUrlQuery } from "../trace/redactUrlQuery"
import { prometheusFormat } from "./prometheusFormat"

it("formats samples", () => {
  expect(
    prometheusFormat([
      { name: "http_requests", value: 3, labels: { route: '/a"b' } },
      { name: "up", value: 1 },
    ]),
  ).toBe('http_requests{route="/a\\"b"} 3\nup 1\n')
  expect(() => prometheusFormat([{ name: "bad name", value: 1 }])).toThrow()
})

it("redacts query secrets", () => {
  expect(redactUrlQuery("/x?a=1&Token=abc&b=2#h", ["token"])).toBe("/x?a=1&Token=[redacted]&b=2#h")
  expect(redactUrlQuery("/x", ["token"])).toBe("/x")
})
