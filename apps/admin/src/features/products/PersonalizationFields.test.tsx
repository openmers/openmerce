import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it } from "vitest"
import { PersonalizationFields } from "./PersonalizationFields"
import { emptyPersonalizationField, type PersonalizationValues } from "./personalizationForm"

function Harness({
  initial,
  disabled = false,
}: {
  initial: PersonalizationValues
  disabled?: boolean
}) {
  const [value, setValue] = useState(initial)
  return <PersonalizationFields value={value} disabled={disabled} onChange={setValue} />
}

const enabledEmpty: PersonalizationValues = { enabled: true, fields: [emptyPersonalizationField()] }

describe("PersonalizationFields", () => {
  it("adds and removes field rows", async () => {
    const user = userEvent.setup()
    render(<Harness initial={{ enabled: false, fields: [] }} />)

    expect(screen.queryByLabelText("Key")).not.toBeInTheDocument()
    await user.click(screen.getByLabelText("Enable personalization"))
    await user.click(screen.getByRole("button", { name: "Add field" }))

    expect(screen.getByLabelText("Key")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Remove field" }))
    expect(screen.queryByLabelText("Key")).not.toBeInTheDocument()
  })

  it("shows text controls and swaps them for options on select", async () => {
    const user = userEvent.setup()
    render(<Harness initial={enabledEmpty} />)

    expect(screen.getByLabelText("Max length")).toBeInTheDocument()
    expect(screen.getByLabelText("Multiline")).toBeInTheDocument()
    expect(screen.queryByLabelText("Options")).not.toBeInTheDocument()

    await user.click(screen.getByRole("combobox", { name: "Type" }))
    await user.click(await screen.findByRole("option", { name: "Select" }))

    expect(screen.getByLabelText("Options")).toBeInTheDocument()
    expect(screen.queryByLabelText("Max length")).not.toBeInTheDocument()
  })

  it("keeps the section disabled without products:write", () => {
    render(<Harness initial={enabledEmpty} disabled />)

    expect(screen.getByLabelText("Enable personalization")).toBeDisabled()
    expect(screen.getByLabelText("Key")).toBeDisabled()
  })
})
