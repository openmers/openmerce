import { toast } from "@openmers/ui"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { $channel } from "../../lib/channel"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => {
  vi.unstubAllGlobals()
  toast.dismiss()
  $channel.set("")
})

const method = (publicId: string, name: string) => ({
  publicId,
  name,
  zoneId: null,
  checkerCode: null,
  checkerArgs: null,
  calculatorCode: "flat",
  calculatorArgs: { amount: 500 },
  taxCategoryCode: "standard",
  pickupLocationId: null,
  channelIds: publicId === "shm_1" ? ["chn_main"] : [],
  createdAt: 0,
  updatedAt: 0,
})

function open(permissions: string[]) {
  const api = mockApi({
    "admin.me": me(permissions),
    "admin.shippingMethods.get": (input) =>
      (input as { publicId: string }).publicId === "shm_1"
        ? method("shm_1", "Express")
        : method("shm_copy", "Express (copy)"),
    "admin.shippingMethods.duplicate": () => ({ ok: true, publicId: "shm_copy" }),
  })
  renderApp("/settings/shipping/shm_1?embedded=1")
  return { api, user: userEvent.setup() }
}

describe("DuplicateShippingMethodButton", () => {
  it("duplicates the method and opens the copy", async () => {
    const { api, user } = open(["settings:read", "settings:write"])
    await user.click(await screen.findByRole("button", { name: "Duplicate" }))
    await waitFor(() =>
      expect(api.callsTo("admin.shippingMethods.duplicate")[0]?.input).toEqual({
        publicId: "shm_1",
      }),
    )
    expect(await screen.findByRole("heading", { name: "Express (copy)" })).toBeInTheDocument()
  })

  it("is hidden without settings:write", async () => {
    open(["settings:read"])
    expect(await screen.findByRole("heading", { name: "Express" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Duplicate" })).toBeNull()
  })
})
