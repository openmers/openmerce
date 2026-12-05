import type { ComponentProps } from "react"
import { cn } from "../../utils/cn"
import { formatMoney } from "../../utils/format"
import { useLocale } from "../../utils/locale"

type Props = Omit<ComponentProps<"span">, "children"> & {
  /** Amount in the currency's minor unit (e.g. cents). */
  amount: number
  currency: string
}

export function Money({ amount, currency, className, ...rest }: Props) {
  const locale = useLocale()

  return (
    <span className={cn("tabular-nums", className)} {...rest}>
      {formatMoney(amount, currency, locale)}
    </span>
  )
}
