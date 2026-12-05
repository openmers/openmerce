import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { LocaleProvider, useLocale } from "./locale"

function Show() {
  return <span>{useLocale()}</span>
}

describe("useLocale", () => {
  it("falls back to the browser language", () => {
    render(<Show />)
    expect(screen.getByText(navigator.language)).toBeInTheDocument()
  })

  it("uses the nearest provider", () => {
    render(
      <LocaleProvider locale="tr">
        <Show />
      </LocaleProvider>,
    )
    expect(screen.getByText("tr")).toBeInTheDocument()
  })
})
