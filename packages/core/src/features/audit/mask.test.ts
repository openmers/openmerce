import { auditLog } from "@openmers/db"
import { describeOnTargets } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { auditStatement } from "./auditStatement"
import { maskAuditValue, maskEmail, maskKindOf, maskPhone, REDACTED } from "./mask"

const NOW = 1_700_000_000_000

describe("maskAuditValue (pure)", () => {
  it("redacts secrets by key name, case and separator independent", () => {
    expect(
      maskAuditValue({
        password: "hunter2",
        user_email: "ali@example.com",
        AccessToken: "tok_live_1",
        clientSecret: "shh",
        apiKey: "key_1",
        authorization: "Bearer abc",
      }),
    ).toEqual({
      password: REDACTED,
      user_email: "a***@example.com",
      AccessToken: REDACTED,
      clientSecret: REDACTED,
      apiKey: REDACTED,
      authorization: REDACTED,
    })
  })

  it("partially masks e-mail and phone, also nested in arrays and objects", () => {
    expect(
      maskAuditValue({
        customer: {
          email: "ali@example.com",
          phoneNumber: 905551234567,
          address: { city: "Ankara" },
        },
        contacts: [{ telefon: "+90 555 123 45 67", note: "primary" }],
      }),
    ).toEqual({
      customer: {
        email: "a***@example.com",
        phoneNumber: "******67",
        address: { city: "Ankara" },
      },
      contacts: [{ telefon: "******67", note: "primary" }],
    })
  })

  it("keeps safe values and does not mutate the input", () => {
    const input = { count: 2, active: true, note: null, tags: ["a", "b"] }
    expect(maskAuditValue(input)).toEqual(input)
    expect(input.tags).toEqual(["a", "b"])
  })

  it("maskKindOf matches full words only, not substrings", () => {
    expect(maskKindOf("token")).toBe("secret")
    expect(maskKindOf("apiKey")).toBe("secret")
    expect(maskKindOf("privateKey")).toBe("secret")
    expect(maskKindOf("phoneNumber")).toBe("phone")
    expect(maskKindOf("user_email")).toBe("email")
    expect(maskKindOf("tokenBudget")).toBe("secret")
    expect(maskKindOf("keyword")).toBeUndefined()
    expect(maskKindOf("telegram")).toBeUndefined()
  })

  it("maskEmail keeps the first character and the domain; maskPhone keeps the last two digits", () => {
    expect(maskEmail("ali@example.com")).toBe("a***@example.com")
    expect(maskEmail("not-an-email")).toBe(REDACTED)
    expect(maskPhone("+90 555 123 45 67")).toBe("******67")
    expect(maskPhone("12")).toBe(REDACTED)
  })
})

describeOnTargets("audit masking at write time", (getDb) => {
  it("auditStatement stores masked before/after without changing the caller", async () => {
    const p = sqlitePlatform(getDb())
    await p.atomic([
      auditStatement(
        p.db,
        {
          publicId: "aud_masked",
          actor: { type: "admin", id: 1 },
          action: "customers:update",
          before: { email: "ali@example.com", phone: "905551234567" },
          after: { email: "veli@example.com", password: "hunter2", role: "admin" },
        },
        NOW,
      ),
    ])
    const [row] = await p.db.select().from(auditLog)
    expect(row?.before).toEqual({ email: "a***@example.com", phone: "******67" })
    expect(row?.after).toEqual({ email: "v***@example.com", password: REDACTED, role: "admin" })
  })
})
