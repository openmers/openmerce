import {
  Button,
  CurrencyInput,
  Heading,
  Table,
  TableCell,
  TableRow,
  Text,
  toast,
} from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatMoney } from "../../lib/format"
import { currencySymbol, toMajorUnits } from "./money"
import { buildPriceItems, type PriceEntryItem, type PriceEntryValues } from "./priceEntry"
import type { PriceRow } from "./priceForm"

function existingRow(rows: PriceRow[], variantId: string): PriceRow | undefined {
  return rows.find((row) => row.variant === variantId && row.minQty === 1)
}

function initialValues(
  variantIds: string[],
  rows: PriceRow[],
  currency: string,
): Record<string, PriceEntryValues> {
  const values: Record<string, PriceEntryValues> = {}
  for (const variantId of variantIds) {
    const row = existingRow(rows, variantId)
    values[variantId] = {
      variantPublicId: variantId,
      amount: row ? toMajorUnits(row.amount, currency) : "",
      compareAt: row?.compareAtAmount == null ? "" : toMajorUnits(row.compareAtAmount, currency),
    }
  }
  return values
}

/** Editable prices for the entered variants; `prices.set` returns one result per row. */
export function PriceEntriesTable({
  priceListId,
  currency,
  variantIds,
  rows,
  canWrite,
}: {
  priceListId: string
  currency: string
  variantIds: string[]
  rows: PriceRow[]
  canWrite: boolean
}) {
  const queryClient = useQueryClient()
  const [values, setValues] = useState(() => initialValues(variantIds, rows, currency))
  const [results, setResults] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const symbol = currencySymbol(currency)
  const byVariant = useMemo(
    () => Object.fromEntries(variantIds.map((id) => [id, existingRow(rows, id)])),
    [rows, variantIds],
  )

  const save = useMutation({
    mutationFn: (items: PriceEntryItem[]) =>
      api.admin.prices.set({ priceListPublicId: priceListId, items }),
    onSuccess: (result, items) => {
      const next: Record<string, string> = {}
      for (const entry of result) {
        const variantId = items[entry.index]?.variantPublicId
        if (!variantId) continue
        next[variantId] = entry.ok ? "Saved" : (entry.message ?? entry.code)
      }
      setResults(next)
      if (result.some((entry) => !entry.ok)) toast.error("Some prices were not saved")
      else toast.success("Prices saved")
      void queryClient.invalidateQueries({
        queryKey: orpc.admin.prices.get.key({
          input: { variantPublicIds: variantIds, priceListPublicIds: [priceListId] },
        }),
      })
    },
    onError: (failure) => setError(toApiError(failure).message),
  })

  function update(variantId: string, field: "amount" | "compareAt", value: string) {
    setValues((current) => {
      const entry = current[variantId] ?? { variantPublicId: variantId, amount: "", compareAt: "" }
      return { ...current, [variantId]: { ...entry, [field]: value } }
    })
  }

  function submit() {
    const entries = variantIds.map((id) => values[id]).filter((entry) => entry !== undefined)
    const built = buildPriceItems(entries, currency)
    setResults({})
    if (built.invalid.length > 0) {
      setError(`Enter a valid amount for: ${built.invalid.join(", ")}`)
      return
    }
    setError(null)
    save.mutate(built.items)
  }

  return (
    <div className="flex flex-col gap-3">
      <Heading level="h3">Prices</Heading>
      {error ? <Text className="text-fg-error">{error}</Text> : null}
      <Table>
        <TableRow>
          <TableCell>Variant</TableCell>
          <TableCell>Amount</TableCell>
          <TableCell>Compare at</TableCell>
          {canWrite ? <TableCell>Result</TableCell> : null}
        </TableRow>
        {variantIds.map((variantId) => {
          const entry = values[variantId]
          const row = byVariant[variantId]
          return (
            <TableRow key={variantId}>
              <TableCell>{variantId}</TableCell>
              <TableCell>
                {canWrite ? (
                  <CurrencyInput
                    size="small"
                    symbol={symbol}
                    code={currency}
                    aria-label={`Amount ${variantId}`}
                    value={entry?.amount ?? ""}
                    onChange={(event) => update(variantId, "amount", event.target.value)}
                  />
                ) : (
                  <Text size="small">{row ? formatMoney(row.amount, currency) : "-"}</Text>
                )}
              </TableCell>
              <TableCell>
                {canWrite ? (
                  <CurrencyInput
                    size="small"
                    symbol={symbol}
                    code={currency}
                    aria-label={`Compare at ${variantId}`}
                    value={entry?.compareAt ?? ""}
                    onChange={(event) => update(variantId, "compareAt", event.target.value)}
                  />
                ) : (
                  <Text size="small">
                    {row?.compareAtAmount == null
                      ? "-"
                      : formatMoney(row.compareAtAmount, currency)}
                  </Text>
                )}
              </TableCell>
              {canWrite ? (
                <TableCell>
                  <Text size="small">{results[variantId] ?? ""}</Text>
                </TableCell>
              ) : null}
            </TableRow>
          )
        })}
      </Table>
      {canWrite ? (
        <div className="flex justify-end">
          <Button type="button" isLoading={save.isPending} onClick={submit}>
            Save prices
          </Button>
        </div>
      ) : null}
    </div>
  )
}
