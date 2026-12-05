import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { DataTableExample } from "./fixtures/DataTableExample"

const popover = () => document.querySelector<HTMLElement>("[data-popover-content]")

function row(key: string) {
  const element = document.querySelector<HTMLElement>(`[data-column-key="${key}"]`)
  if (!element) throw new Error(`row "${key}" not found`)
  return element
}

function dragged() {
  return {
    effectAllowed: "move",
    dropEffect: "none",
    setData: vi.fn(),
    getData: vi.fn(() => "status"),
  } as unknown as DataTransfer
}

async function open(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Reorder columns" }))
  await waitFor(() => expect(popover()).not.toBeNull())
  return within(popover() as HTMLElement)
}

describe("DataTableColumnOrderMenu", () => {
  it("moves a column down with the buttons and reports the full order", async () => {
    const user = userEvent.setup()
    const onColumnOrderChange = vi.fn()
    render(<DataTableExample onColumnOrderChange={onColumnOrderChange} />)

    const panel = await open(user)
    await user.click(panel.getByRole("button", { name: "Move Name down" }))

    expect(onColumnOrderChange).toHaveBeenLastCalledWith([
      "select",
      "status",
      "name",
      "featured",
      "action",
    ])
  })

  it("moves a column with the arrow keys", async () => {
    const user = userEvent.setup()
    const onColumnOrderChange = vi.fn()
    render(<DataTableExample onColumnOrderChange={onColumnOrderChange} />)

    const panel = await open(user)
    panel.getByRole("button", { name: "Move Status up" }).focus()
    await user.keyboard("{ArrowUp}")

    expect(onColumnOrderChange).toHaveBeenLastCalledWith([
      "select",
      "status",
      "name",
      "featured",
      "action",
    ])
  })

  it("reorders with native drag and drop", async () => {
    const user = userEvent.setup()
    const onColumnOrderChange = vi.fn()
    render(<DataTableExample onColumnOrderChange={onColumnOrderChange} />)
    await open(user)

    const dataTransfer = dragged()
    fireEvent.dragStart(row("status"), { dataTransfer })
    fireEvent.dragOver(row("featured"), { dataTransfer })
    fireEvent.drop(row("featured"), { dataTransfer })

    expect(onColumnOrderChange).toHaveBeenLastCalledWith([
      "select",
      "name",
      "featured",
      "status",
      "action",
    ])
  })

  it("keeps the pinned selection and action columns at the edges", async () => {
    const user = userEvent.setup()
    const onColumnOrderChange = vi.fn()
    render(<DataTableExample onColumnOrderChange={onColumnOrderChange} />)

    const panel = await open(user)
    expect(panel.queryByText("select")).toBeNull()
    expect(panel.queryByText("action")).toBeNull()
    await user.click(panel.getByRole("button", { name: "Move Featured up" }))

    const order = onColumnOrderChange.mock.calls.at(-1)?.[0] as string[]
    expect(order[0]).toBe("select")
    expect(order.at(-1)).toBe("action")
  })

  it("renders nothing when column order is not controlled", () => {
    render(<DataTableExample enableColumnOrder={false} />)

    expect(screen.queryByRole("button", { name: "Reorder columns" })).toBeNull()
  })
})
