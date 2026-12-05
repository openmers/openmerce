import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { LocaleProvider } from "../../utils/locale"
import { Money } from "./Money"

describe("Money", () => {
  it("formats the minor amount in the given currency", () => {
    render(
      <LocaleProvider locale="en-US">
        <Money amount={1999} currency="EUR" />
      </LocaleProvider>,
    )

    expect(screen.getByText("€19.99")).toBeInTheDocument()
  })

  it("uses the nearest locale", () => {
    render(
      <LocaleProvider locale="de-DE">
        <Money amount={1234} currency="EUR" />
      </LocaleProvider>,
    )

    expect(screen.getByText(/12,34/)).toBeInTheDocument()
  })

  it("renders tabular numerals on a span", () => {
    render(
      <LocaleProvider locale="en-US">
        <Money amount={500} currency="USD" />
      </LocaleProvider>,
    )

    const money = screen.getByText("$5.00")
    expect(money.tagName).toBe("SPAN")
    expect(money).toHaveClass("tabular-nums")
  })

  it("merges a consumer class and passes rest props", () => {
    render(
      <LocaleProvider locale="en-US">
        <Money amount={500} currency="USD" className="text-right" data-testid="price" />
      </LocaleProvider>,
    )

    const money = screen.getByTestId("price")
    expect(money).toHaveClass("tabular-nums", "text-right")
  })
})
