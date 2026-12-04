import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { ApprovalCard } from "./ApprovalCard"

const call = {
  messageSeq: 2,
  callId: "call_1_0",
  name: "payments_refund",
  input: JSON.stringify({
    id: "pay_1",
    amount: 600,
    currency: "USD",
    idempotencyKey: "refund-key-1",
  }),
  status: "pending_approval",
  resultSummary: null,
  risk: "money" as const,
  parsedInput: { id: "pay_1", amount: 600, currency: "USD", idempotencyKey: "refund-key-1" },
}

describe("approval card", () => {
  it("renders the input fields and reports approve or reject", async () => {
    const onApprove = vi.fn()
    const onReject = vi.fn()
    const user = userEvent.setup()
    render(<ApprovalCard call={call} onApprove={onApprove} onReject={onReject} />)

    expect(screen.getByText("payments_refund")).toBeInTheDocument()
    expect(screen.getByText("money")).toBeInTheDocument()
    expect(screen.getByText("600 USD")).toBeInTheDocument()
    expect(screen.getByText("pay_1")).toBeInTheDocument()
    expect(screen.getByText("refund-key-1")).toBeInTheDocument()
    expect(screen.getByText("This cannot be undone.")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /approve/i }))
    await user.click(screen.getByRole("button", { name: /reject/i }))
    expect(onApprove).toHaveBeenCalledWith("call_1_0")
    expect(onReject).toHaveBeenCalledWith("call_1_0")
  })
})
