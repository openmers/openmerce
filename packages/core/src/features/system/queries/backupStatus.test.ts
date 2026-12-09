import { describe, expect, it } from "vitest"
import { backupStatus } from "./backupStatus"

describe("backupStatus", () => {
  it("reads the replica url and the off switch", () => {
    expect(backupStatus({})).toBe("missing")
    expect(backupStatus({ LITESTREAM_REPLICA_URL: "s3://b/p" })).toBe("configured")
    expect(backupStatus({ OPENMERS_BACKUP: "off", LITESTREAM_REPLICA_URL: "s3://b/p" })).toBe(
      "disabled",
    )
  })
})
