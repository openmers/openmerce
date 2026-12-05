import { admin } from "@openmers/contract"
import { ORPCError } from "@orpc/server"
import { describe, expect, it } from "vitest"
import { agentTools, runTool } from "./registry"

const tools = agentTools(admin)

describe("agent tool registry", () => {
  it("exposes read, write and risky tools generated from the contract", () => {
    expect(tools.map((t) => t.name)).toEqual([
      "apps_installPrivate",
      "apps_list",
      "apps_resumeWebhooks",
      "apps_sessionToken",
      "apps_uninstall",
      "channels_list",
      "orders_cancel",
      "orders_get",
      "orders_list",
      "outbox_listDead",
      "outbox_requeue",
      "payments_capture",
      "payments_refund",
      "products_create",
      "products_delete",
      "products_get",
      "products_list",
      "products_update",
      "products_variants_create",
      "products_variants_update",
      "tax_categories_list",
      "tax_presets_list",
      "tax_presets_use",
      "tax_rates_set",
      "themes_publishBuild",
      "themes_publishSettings",
      "themes_rollback",
      "themes_saveDraftSettings",
      "themes_state",
    ])
    expect(tools.filter((t) => t.risk === "write")).toHaveLength(6)
    const risky = (risk: string) => tools.filter((t) => t.risk === risk).map((t) => t.name)
    expect({ destructive: risky("destructive"), money: risky("money") }).toEqual({
      destructive: [
        "apps_installPrivate",
        "apps_uninstall",
        "outbox_requeue",
        "products_delete",
        "themes_publishBuild",
        "themes_publishSettings",
        "themes_rollback",
      ],
      money: [
        "orders_cancel",
        "payments_capture",
        "payments_refund",
        "tax_presets_use",
        "tax_rates_set",
      ],
    })
    const params = JSON.stringify(tools.map((t) => t.def.function.parameters))
    expect(params).not.toMatch(/minLength|maxLength|minItems|maxItems/)
  })

  it("exposes the procedure input fields to the model", () => {
    const create = tools.find((t) => t.name === "products_create")
    const params = create?.def.function.parameters as { properties?: Record<string, unknown> }
    expect(Object.keys(params.properties ?? {})).toEqual(
      expect.arrayContaining(["translations", "variants"]),
    )
  })

  it("names the failing fields of a validation error", async () => {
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
