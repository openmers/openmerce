import { expect, it } from "vitest"
import { checkTheme } from "./checkTheme"

it("flags forbidden patterns and skips non-source files", () => {
  const problems = checkTheme([
    { path: "a.ts", content: 'const x = 1\nfetch("/x")\nconst k = process.env.KEY' },
    { path: "b.ts", content: 'await import(name)\nawait import("./ok")' },
    { path: "c.css", content: "fetch(" },
    { path: "d.ts", content: "eval('1')" },
  ])
  expect(problems).toEqual([
    { path: "a.ts", line: 2, rule: "fetch" },
    { path: "a.ts", line: 3, rule: "process" },
    { path: "a.ts", line: 3, rule: "env" },
    { path: "b.ts", line: 1, rule: "dynamic import" },
    { path: "d.ts", line: 1, rule: "eval" },
  ])
})
