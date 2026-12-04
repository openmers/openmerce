import { admin } from "@openmers/contract"
import { ORPCError } from "@orpc/server"
import { describe, expect, it } from "vitest"
import { agentTools, runTool } from "./registry"

describe("agent tool registry", () => {
  it("exposes the procedure input fields to the model", () => {
    const create = agentTools(admin).find((t) => t.name === "products_create")
    const params = create?.def.function.parameters as { properties?: Record<string, unknown> }
    expect(Object.keys(params.properties ?? {})).toEqual(
      expect.arrayContaining(["translations", "variants"]),
    )
  })

  it("names the failing fields of a validation error", async () => {
    const tools = agentTools(admin)
    const invoke = async () => {
      throw new ORPCError("BAD_REQUEST", {
        message: "Input validation failed",
        cause: { issues: [{ path: ["variants", 0, "sku"], message: "Required" }] },
      })
    }
    const result = await runTool(tools, invoke, "products_list", "{}")
    expect(result.content).toContain("variants.0.sku: Required")
  })
})
