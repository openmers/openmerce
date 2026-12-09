import { admin } from "@openmers/contract"
import { ORPCError } from "@orpc/server"
import { describe, expect, it } from "vitest"
import { agentTools, runTool } from "./registry"

const tools = agentTools(admin)

describe("agent tool registry", () => {
  it("exposes read, write and risky tools generated from the contract", () => {
    expect(tools.map((t) => t.name)).toEqual([
      "admins_get",
      "admins_list",
      "apps_installPrivate",
      "apps_list",
      "apps_resumeWebhooks",
      "apps_sessionToken",
      "apps_uninstall",
      "channels_domains_add",
      "channels_domains_remove",
      "channels_domains_setPrimary",
      "channels_get",
      "channels_list",
      "channels_update",
      "collections_add_products",
      "collections_create",
      "collections_delete",
      "collections_get",
      "collections_list",
      "collections_move",
      "collections_remove_products",
      "collections_set_channels",
      "collections_set_products",
      "collections_update",
      "customers_anonymize",
      "customers_get",
      "customers_list",
      "documents_batch",
      "documents_get",
      "facets_create",
      "facets_delete",
      "facets_get",
      "facets_list",
      "facets_set_channels",
      "facets_update",
      "facets_values_create",
      "facets_values_delete",
      "facets_values_set_channels",
      "facets_values_update",
      "fulfillments_cancel",
      "fulfillments_create",
      "fulfillments_list",
      "fulfillments_markDelivered",
      "fulfillments_markShipped",
      "media_confirm",
      "media_create",
      "media_delete",
      "media_list",
      "notifications_list",
      "notifications_preview",
      "notifications_settings_update",
      "notifications_templates_get",
      "notifications_templates_reset",
      "notifications_templates_save",
      "notifications_testSend",
      "orders_cancel",
      "orders_get",
      "orders_list",
      "orders_transition",
      "outbox_listDead",
      "outbox_requeue",
      "pages_create",
      "pages_delete",
      "pages_get",
      "pages_list",
      "pages_set_channels",
      "pages_update",
      "payment_methods_create",
      "payment_methods_delete",
      "payment_methods_get",
      "payment_methods_list",
      "payment_methods_set_channels",
      "payment_methods_update",
      "payments_capture",
      "payments_confirmTransfer",
      "payments_refund",
      "posts_create",
      "posts_delete",
      "posts_get",
      "posts_list",
      "posts_set_channels",
      "posts_set_tags",
      "posts_update",
      "postTags_create",
      "postTags_delete",
      "postTags_get",
      "postTags_list",
      "postTags_update",
      "priceLists_create",
      "priceLists_delete",
      "priceLists_list",
      "priceLists_update",
      "prices_get",
      "prices_set",
      "products_create",
      "products_createMany",
      "products_delete",
      "products_deleteMany",
      "products_get",
      "products_list",
      "products_update",
      "products_upsertMany",
      "products_variants_create",
      "products_variants_remove",
      "products_variants_update",
      "promotions_create",
      "promotions_delete",
      "promotions_get",
      "promotions_list",
      "promotions_set_channels",
      "promotions_update",
      "redirects_create",
      "redirects_delete",
      "redirects_import",
      "redirects_list",
      "reports_export",
      "reports_overview",
      "reports_rebuild",
      "reports_taxSummary",
      "reports_topProducts",
      "returns_approve",
      "returns_create",
      "returns_get",
      "returns_list",
      "returns_receive",
      "returns_reject",
      "returns_setShipment",
      "returns_settings_get",
      "returns_settings_update",
      "roles_get",
      "roles_list",
      "roles_permissions",
      "shipping_methods_create",
      "shipping_methods_delete",
      "shipping_methods_get",
      "shipping_methods_list",
      "shipping_methods_set_channels",
      "shipping_methods_update",
      "stock_levels_adjust",
      "stock_levels_get",
      "stock_locations_create",
      "stock_locations_list",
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
    expect(tools.filter((t) => t.risk === "write")).toHaveLength(55)
    const risky = (risk: string) => tools.filter((t) => t.risk === risk).map((t) => t.name)
    expect({ destructive: risky("destructive"), money: risky("money") }).toEqual({
      destructive: [
        "apps_installPrivate",
        "apps_uninstall",
        "channels_domains_remove",
        "collections_delete",
        "collections_remove_products",
        "collections_set_channels",
        "collections_set_products",
        "customers_anonymize",
        "facets_delete",
        "facets_set_channels",
        "facets_values_delete",
        "facets_values_set_channels",
        "media_delete",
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

  it("keeps a domain error code in the tool result", async () => {
    const invoke = async () => {
      throw new ORPCError("ENTITLEMENT_EXCEEDED", {
        message: "entitlement exceeded: orders.monthly",
      })
    }
    const result = await runTool(tools, invoke, "products_list", "{}")
    expect(result.ok).toBe(false)
    expect(JSON.parse(result.content)).toEqual({
      error: {
        code: "ENTITLEMENT_EXCEEDED",
        message: "entitlement exceeded: orders.monthly",
      },
    })
  })
})
