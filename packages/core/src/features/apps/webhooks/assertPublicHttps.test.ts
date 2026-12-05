import { describe, expect, it } from "vitest"
import { assertPublicHttps } from "./assertPublicHttps"

const publicResolve = async () => ["93.184.216.34"]

describe("assertPublicHttps", () => {
  it.each([
    ["http://example.com/hooks", "non-https"],
    ["https://user:pass@example.com/hooks", "credentials"],
    ["https://localhost/hooks", "localhost"],
    ["https://api.localhost/hooks", "localhost subdomain"],
    ["https://127.0.0.1/hooks", "loopback"],
    ["https://10.1.2.3/hooks", "10/8"],
    ["https://172.16.0.1/hooks", "172.16/12"],
    ["https://192.168.1.1/hooks", "192.168/16"],
    ["https://169.254.169.254/latest/meta-data", "link-local metadata"],
    ["https://100.64.0.1/hooks", "CGNAT"],
    ["https://0.0.0.0/hooks", "0/8"],
    ["https://224.0.0.1/hooks", "multicast"],
    ["https://[::1]/hooks", "IPv6 loopback"],
    ["https://[fc00::1]/hooks", "ULA"],
    ["https://[fe80::1]/hooks", "IPv6 link-local"],
    ["https://[::ffff:127.0.0.1]/hooks", "IPv4-mapped loopback"],
  ])("rejects %s (%s)", async (url) => {
    await expect(assertPublicHttps(url)).rejects.toMatchObject({ code: "INVALID_WEBHOOK_URL" })
  })

  it("accepts a public https URL", async () => {
    await expect(assertPublicHttps("https://example.com/hooks")).resolves.toBeInstanceOf(URL)
  })

  it("checks resolved addresses at delivery time", async () => {
    await expect(
      assertPublicHttps("https://hooks.example.com/x", { resolve: publicResolve }),
    ).resolves.toBeInstanceOf(URL)
    for (const address of ["10.0.0.5", "::1", "::ffff:192.168.0.1", "169.254.169.254"]) {
      await expect(
        assertPublicHttps("https://hooks.example.com/x", { resolve: async () => [address] }),
      ).rejects.toMatchObject({ code: "INVALID_WEBHOOK_URL" })
    }
  })

  it("fails closed when the host cannot be resolved", async () => {
    await expect(
      assertPublicHttps("https://hooks.example.com/x", { resolve: async () => [] }),
    ).rejects.toMatchObject({ code: "INVALID_WEBHOOK_URL" })
  })

  it("allows localhost and private targets only with the dev flag", async () => {
    await expect(
      assertPublicHttps("https://localhost:8443/hooks", { allowPrivate: true }),
    ).resolves.toBeInstanceOf(URL)
    await expect(
      assertPublicHttps("https://127.0.0.1/hooks", {
        allowPrivate: true,
        resolve: async () => ["127.0.0.1"],
      }),
    ).resolves.toBeInstanceOf(URL)
  })
})
