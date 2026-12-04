import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { ResizableSplit } from "./ResizableSplit"

describe("ResizableSplit", () => {
  it("renders both panes and a separator at the default size", () => {
    render(<ResizableSplit start={<p>Left</p>} end={<p>Right</p>} defaultSize={40} />)

    expect(screen.getByText("Left")).toBeInTheDocument()
    expect(screen.getByText("Right")).toBeInTheDocument()
    expect(screen.getByRole("separator", { name: "Resize panels" })).toHaveAttribute(
      "aria-valuenow",
      "40",
    )
  })

  it("resizes with arrow keys within the bounds", () => {
    render(<ResizableSplit start="a" end="b" defaultSize={78} maxSize={80} handleLabel="Split" />)
    const handle = screen.getByRole("separator", { name: "Split" })

    fireEvent.keyDown(handle, { key: "ArrowLeft" })
    expect(handle).toHaveAttribute("aria-valuenow", "76")

    fireEvent.keyDown(handle, { key: "ArrowRight" })
    fireEvent.keyDown(handle, { key: "ArrowRight" })
    expect(handle).toHaveAttribute("aria-valuenow", "80")
  })
})
