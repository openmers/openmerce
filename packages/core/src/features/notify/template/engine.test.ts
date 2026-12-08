import { describe, expect, it } from "vitest"
import { renderTemplate, TemplateError } from "./engine"

const errorCode = (source: string, data: unknown = {}) => {
  try {
    renderTemplate(source, data)
  } catch (error) {
    if (error instanceof TemplateError) return error.code
    throw error
  }
  return undefined
}

describe("renderTemplate", () => {
  it("interpolates and escapes values in html mode", () => {
    expect(renderTemplate("<p>{{ order.number }}</p>", { order: { number: "A<&>1" } })).toBe(
      "<p>A&lt;&amp;&gt;1</p>",
    )
    expect(renderTemplate("{{ name }}", { name: "Ali & Veli" }, "text")).toBe("Ali & Veli")
  })

  it("renders if/else and treats empty values as false", () => {
    const template = "{{#if user}}hi {{ user.name }}{{else}}guest{{/if}}"
    expect(renderTemplate(template, { user: { name: "Ada" } })).toBe("hi Ada")
    expect(renderTemplate(template, { user: null })).toBe("guest")
    expect(renderTemplate(template, {})).toBe("guest")
  })

  it("iterates arrays with item fields resolving before the outer scope", () => {
    const template =
      "{{#each lines}}{{ name }}:{{ quantity }}@{{ currency }};{{/each}}{{ currency }}"
    const data = {
      currency: "USD",
      lines: [
        { name: "One", quantity: 1 },
        { name: "Two", quantity: 2 },
      ],
    }
    expect(renderTemplate(template, data, "text")).toBe("One:1@USD;Two:2@USD;USD")
  })

  it("supports nested blocks", () => {
    const template =
      "{{#each orders}}{{#if paid}}[{{ ref }}]{{#each items}}{{ sku }}{{/each}}{{else}}(unpaid){{/if}}{{/each}}"
    const data = {
      orders: [
        { ref: "O1", paid: true, items: [{ sku: "A" }, { sku: "B" }] },
        { ref: "O2", paid: false, items: [] },
      ],
    }
    expect(renderTemplate(template, data, "text")).toBe("[O1]AB(unpaid)")
  })

  it("missing and non-primitive values render as empty strings", () => {
    expect(renderTemplate("a{{ missing.deep }}b", {})).toBe("ab")
    expect(renderTemplate("{{ object }}", { object: { a: 1 } })).toBe("")
  })

  it("never resolves prototype or inherited keys", () => {
    expect(renderTemplate("{{ toString }}", {})).toBe("")
    expect(errorCode("{{ constructor }}")).toBe("invalid_path")
    expect(errorCode("{{ __proto__ }}")).toBe("invalid_path")
    expect(errorCode("{{ constructor.name }}")).toBe("invalid_path")
  })

  it("throws typed errors for malformed templates", () => {
    expect(errorCode("hello {{ name")).toBe("malformed_tag")
    expect(errorCode("{{#if a}}x")).toBe("unclosed_block")
    expect(errorCode("{{#each a}}x")).toBe("unclosed_block")
    expect(errorCode("{{/if}}")).toBe("unexpected_tag")
    expect(errorCode("{{else}}")).toBe("unexpected_tag")
    expect(errorCode("{{#each a}}{{else}}{{/each}}")).toBe("unexpected_tag")
    expect(errorCode("{{#raw}}")).toBe("unknown_block")
    expect(errorCode("{{& name }}")).toBe("invalid_path")
    expect(errorCode("{{ a..b }}")).toBe("invalid_path")
    expect(errorCode("{{#if}}x{{/if}}")).toBe("unknown_block")
  })
})
