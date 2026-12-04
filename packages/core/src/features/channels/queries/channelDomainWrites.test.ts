import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { createDefaultChannel } from "../createDefaultChannel"
import { removeChannelDomain, setPrimaryChannelDomain } from "./channelDomainWrites"
import { insertChannel } from "./insertChannel"
import { insertChannelDomain } from "./insertChannelDomain"
import { loadChannels } from "./loadChannels"
import { updateChannel } from "./updateChannel"

const NOW = 1_700_000_000_000

describeOnTargets("channel domain writes", (getDb) => {
  const platform = () => sqlitePlatform(getDb())
  const first = async (p: ReturnType<typeof platform>) => {
    const ch = (await loadChannels(p))[0]
    if (!ch) throw new Error("no channel")
    return ch
  }

  it("removeChannelDomain keeps the last domain of the default channel", async () => {
    const p = platform()
    await createDefaultChannel(p, { publicId: "chn_a", domain: "one.com" }, NOW)
    const ch = await first(p)
    expect(await removeChannelDomain(p, ch.id, "one.com")).toBe(0)

    await insertChannelDomain(p, { channelId: ch.id, domain: "two.com" }, NOW)
    expect(await removeChannelDomain(p, ch.id, "TWO.com")).toBe(1)
    expect((await first(p)).domains.map((d) => d.domain)).toEqual(["one.com"])
  })

  it("removeChannelDomain may empty a non-default channel", async () => {
    const p = platform()
    await insertChannel(
      p,
      { code: "b", defaultCurrency: "USD", currencies: ["USD"], langs: ["en"] },
      NOW,
    )
    const ch = await first(p)
    await insertChannelDomain(p, { channelId: ch.id, domain: "b.com", isPrimary: true }, NOW)
    expect(await removeChannelDomain(p, ch.id, "b.com")).toBe(1)
  })

  it("setPrimaryChannelDomain swaps the primary; an unknown domain changes nothing", async () => {
    const p = platform()
    await createDefaultChannel(p, { publicId: "chn_a", domain: "one.com" }, NOW)
    const ch = await first(p)
    await insertChannelDomain(p, { channelId: ch.id, domain: "two.com" }, NOW)

    expect(await setPrimaryChannelDomain(p, ch.id, "missing.com", NOW)).toBe(0)
    expect((await first(p)).domains.find((d) => d.isPrimary)?.domain).toBe("one.com")

    expect(await setPrimaryChannelDomain(p, ch.id, "two.com", NOW + 1)).toBe(1)
    const domains = (await first(p)).domains
    expect(domains.map((d) => [d.domain, d.isPrimary, d.secondaryMode])).toEqual([
      ["one.com", false, "serve"],
      ["two.com", true, null],
    ])
  })

  it("updateChannel with an expected version only writes the current version", async () => {
    const p = platform()
    await createDefaultChannel(p, { publicId: "chn_a", domain: "one.com" }, NOW)
    const ch = await first(p)
    expect(await updateChannel(p, ch.id, { timezone: "Europe/Berlin" }, NOW, 5)).toBe(0)
    expect(await updateChannel(p, ch.id, { timezone: "Europe/Berlin" }, NOW, 0)).toBe(1)
    await expect(
      updateChannel(
        p,
        ch.id,
        { defaultCurrency: "EUR", currencies: ["USD"], defaultLang: "en", langs: ["en"] },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "INVALID_CHANNEL" })
  })
})
