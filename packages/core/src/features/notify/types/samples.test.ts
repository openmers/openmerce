import { describe, expect, it } from "vitest"
import { renderTemplate } from "../template/engine"
import { defaultTemplates, NOTIFICATION_TYPES } from "./registry"

describe("notification samples", () => {
  for (const [code, definition] of Object.entries(NOTIFICATION_TYPES)) {
    it(`${code}: sample satisfies the data schema`, () => {
      expect(() => definition.dataSchema.parse(definition.sample)).not.toThrow()
    })

    for (const lang of ["en", "tr"] as const) {
      it(`${code}/${lang}: every default part renders with the sample`, () => {
        const data = definition.dataSchema.parse(definition.sample)
        const template = defaultTemplates(definition, lang)
        expect(() => renderTemplate(template.subject, data, "text")).not.toThrow()
        expect(renderTemplate(template.subject, data, "text").length).toBeGreaterThan(0)
        expect(() => renderTemplate(template.html, data, "html")).not.toThrow()
        expect(() => renderTemplate(template.text, data, "text")).not.toThrow()
      })
    }
  }
})
