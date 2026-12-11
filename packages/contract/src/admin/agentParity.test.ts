import { describe, expect, it } from "vitest"
import { getAgentTool } from "../shared/agentTool"
import { isProcedure } from "../shared/procedure"
import { AGENT_EXEMPT } from "./agentExempt"
import { admin } from "./index"

type Node = Record<string, unknown>

function procedures(node: Node, path: string[] = []): [string, unknown][] {
  if (isProcedure(node)) return [[path.join("."), node]]
  return Object.entries(node).flatMap(([key, value]) => procedures(value as Node, [...path, key]))
}

const all = procedures(admin)

describe("agent parity", () => {
  it("every Admin procedure is an agent tool or explicitly exempt", () => {
    expect(all.length).toBeGreaterThan(0)
    const missing = all
      .filter(([path, proc]) => !getAgentTool(proc as never) && !(path in AGENT_EXEMPT))
      .map(([path]) => path)
    expect(missing).toEqual([])
  })

  it("no stale exemption: every listed path is a real procedure", () => {
    const paths = new Set(all.map(([path]) => path))
    const stale = Object.keys(AGENT_EXEMPT).filter((path) => !paths.has(path))
    expect(stale).toEqual([])
  })

  it("every exemption gives a reason", () => {
    for (const [path, reason] of Object.entries(AGENT_EXEMPT)) {
      expect(reason.trim().length, path).toBeGreaterThan(0)
    }
  })

  it("bulk and removal tools carry the risky flags", () => {
    expect(getAgentTool(admin.products.createMany as never)).toMatchObject({ risk: "write" })
    expect(getAgentTool(admin.products.upsertMany as never)).toMatchObject({ risk: "write" })
    expect(getAgentTool(admin.products.deleteMany as never)).toMatchObject({ risk: "destructive" })
    expect(getAgentTool(admin.products.variants.remove as never)).toMatchObject({
      risk: "destructive",
    })
    expect(getAgentTool(admin.products.digital.remove as never)).toMatchObject({
      risk: "destructive",
    })
    expect(getAgentTool(admin.prices.set as never)).toMatchObject({ risk: "destructive" })
    expect(getAgentTool(admin.payments.confirmTransfer as never)).toMatchObject({ risk: "money" })
  })
})
