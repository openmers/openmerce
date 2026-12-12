import { admin, RpcError } from "@openmers/contract"
import { describe, expect, it } from "vitest"
import { agentTools, runTool } from "./registry"
import { EXPECTED_TOOL_NAMES } from "./registry.names"

const tools = agentTools(admin)
describe("agent tool registry", () => {
  it("exposes read, write and risky tools generated from the contract", () => {
    expect(tools.map((t) => t.name)).toEqual(EXPECTED_TOOL_NAMES)
    expect(tools.filter((t) => t.risk === "write")).toHaveLength(84)
    const risky = (risk: string) => tools.filter((t) => t.risk === risk).map((t) => t.name)
    expect({ destructive: risky("destructive"), money: risky("money") }).toEqual({
      destructive: [
        "apiKeys_revoke",
        "apps_installPrivate",
        "apps_uninstall",
        "channels_domains_remove",
        "collections_delete",
        "collections_remove_products",
        "collections_set_channels",
        "collections_set_products",
        "customers_anonymize",
        "customers_merge",
        "facets_delete",
        "facets_set_channels",
        "facets_values_delete",
        "facets_values_set_channels",
        "media_delete",
        "menus_delete",
        "outbox_requeue",
        "pages_delete",
        "pages_set_channels",
        "payment_methods_delete",
        "payment_methods_set_channels",
        "posts_delete",
        "posts_set_channels",
        "posts_set_tags",
        "postTags_delete",
        "priceLists_delete",
        "prices_set",
        "products_delete",
        "products_deleteMany",
        "products_digital_remove",
        "products_variants_changeUnitFactor",
        "products_variants_remove",
        "promotions_delete",
        "promotions_set_channels",
        "redirects_delete",
        "shipping_methods_delete",
        "shipping_methods_set_channels",
        "themes_publishBuild",
        "themes_publishSettings",
        "themes_rollback",
      ],
      money: [
        "orders_cancel",
        "payments_capture",
        "payments_confirmTransfer",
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
    const params = JSON.stringify(create?.def.function.parameters)
    expect(params).toContain('"translations"')
    expect(params).toContain('"variants"')
  })
  it("names the failing fields of a validation error", async () => {
    const invoke = async () => {
      throw new RpcError("BAD_REQUEST", {
        message: "Input validation failed",
        cause: { issues: [{ path: ["variants", 0, "sku"], message: "Required" }] },
      })
    }
    const result = await runTool(tools, invoke, "products_list", "{}")
    expect(result.content).toContain("variants.0.sku: Required")
  })
  it("keeps a domain error code in the tool result", async () => {
    const invoke = async () => {
      throw new RpcError("ENTITLEMENT_EXCEEDED", {
        message: "entitlement exceeded: orders.monthly",
      })
    }
    const result = await runTool(tools, invoke, "products_list", "{}")
    expect(result.ok).toBe(false)
    expect(JSON.parse(result.content)).toEqual({
      error: { code: "ENTITLEMENT_EXCEEDED", message: "entitlement exceeded: orders.monthly" },
    })
  })

  it("redacts secret-looking values from a tool result", async () => {
    const invoke = async () => ({ note: "key sk-abcdefghijklmnop1234 here" })
    const result = await runTool(tools, invoke, "products_list", "{}")
    expect(result.content).not.toContain("sk-abcdefghijklmnop1234")
    expect(result.content).toContain("[redacted]")
  })
})
