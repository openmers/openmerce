import { screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const session = { id: "ags_1", title: "Best sellers", status: "idle", createdAt: 1, updatedAt: 1 }

describe("chat panel", () => {
  it("shows the no-key notice and keeps sending off when the agent is not configured", async () => {
    mockApi({ "admin.me": me([]), "admin.agent.status": () => ({ configured: false }) })
    renderApp("/")

    expect(await screen.findByText("No LLM key configured")).toBeInTheDocument()
    expect(screen.getByLabelText("Message")).toBeDisabled()
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled()
  })

  it("renders the persisted transcript with reasoning and tool cards", async () => {
    const api = mockApi({
      "admin.me": me(["agent:use"]),
      "admin.agent.status": () => ({ configured: true, model: "m" }),
      "admin.agent.sessions.list": () => ({ items: [session] }),
      "admin.agent.sessions.get": () => ({
        session,
        messages: [
          { seq: 1, role: "user", text: "What sells best?", reasoning: null },
          { seq: 2, role: "assistant", text: null, reasoning: "Read the products." },
          { seq: 4, role: "assistant", text: "The T-shirt.", reasoning: null },
        ],
        toolCalls: [
          {
            messageSeq: 2,
            callId: "c1",
            name: "products_list",
            input: "{}",
            status: "done",
            resultSummary: "3 rows",
          },
        ],
      }),
    })
    renderApp("/s/ags_1")

    const log = await screen.findByRole("log", { name: "Messages" })
    expect(await within(log).findByText("The T-shirt.")).toBeInTheDocument()
    expect(within(log).getByText("What sells best?")).toBeInTheDocument()
    expect(within(log).getByText("Reasoning")).toBeInTheDocument()
    expect(within(log).getByText("products_list")).toBeInTheDocument()
    expect(within(log).getByText("3 rows")).toBeInTheDocument()
    expect(screen.queryByText("No LLM key configured")).not.toBeInTheDocument()
    expect(screen.getByLabelText("Message")).toBeEnabled()
    expect(api.callsTo("admin.agent.events")).toHaveLength(0)
  })
})
