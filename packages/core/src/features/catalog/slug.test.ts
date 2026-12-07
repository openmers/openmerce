import { describe, expect, it } from "vitest"
import { toSlug } from "./slug"

describe("toSlug", () => {
  it("transliterates Turkish letters", () => {
    expect(toSlug("Kırmızı İnce Şağ Gömlek Ütü", "tr")).toBe("kirmizi-ince-sag-gomlek-utu")
  })

  it("uses the German locale map", () => {
    expect(toSlug("Grün & Blau", "de")).toBe("gruen-und-blau")
  })

  it("treats dots and slashes as word separators", () => {
    expect(toSlug("T-Shirt 2.0 / Red", "en")).toBe("t-shirt-2-0-red")
  })

  it("keeps Chinese and Hindi letters and marks", () => {
    expect(toSlug("衬衫 蓝色", "zh")).toBe("衬衫-蓝色")
    expect(toSlug("लाल कमीज़", "hi")).toBe("लाल-कमीज़")
  })

  it("returns an empty string when nothing survives", () => {
    expect(toSlug("???", "en")).toBe("")
  })

  it("collapses separators, trims and caps at 200 characters", () => {
    expect(toSlug("  A   --  B  ", "en")).toBe("a-b")
    const long = toSlug("a".repeat(250), "en")
    expect(long).toHaveLength(200)
    expect(long.endsWith("-")).toBe(false)
  })
})
