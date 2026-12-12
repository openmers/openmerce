import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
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

  it("sends once while a send is in flight and reports a failed new session", async () => {
    const user = userEvent.setup()
    const api = mockApi({
      "admin.me": me(["agent:use"]),
      "admin.agent.status": () => ({ configured: true, model: "m" }),
      "admin.agent.sessions.list": () => ({ items: [session] }),
      "admin.agent.sessions.get": () => ({ session, messages: [], toolCalls: [] }),
      // Never answers: the first send stays pending.
      "admin.agent.send": () => new Promise(() => {}),
      "admin.agent.sessions.create": () => {
        throw new ApiFail("INTERNAL", 500)
      },
    })
    renderApp("/s/ags_1")

    const message = await screen.findByLabelText("Message")
    await vi.waitFor(() => expect(message).toBeEnabled())
    await user.click(message)
    await user.paste("Hello")
    const send = screen.getByRole("button", { name: "Send" })
    await user.click(send)
    await user.click(send)
    expect(api.callsTo("admin.agent.send")).toHaveLength(1)
    expect(send).toBeDisabled()

    await user.click(screen.getByRole("button", { name: "New" }))
    expect(await screen.findByText("A new session could not be started.")).toBeInTheDocument()
  })
})
