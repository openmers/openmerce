import { Alert, Button, Hint, Input, Label, Skeleton, Text, toast } from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"

/** Upper bound shared with the core settings schema. */
const MAX_LOW_STOCK_THRESHOLD = 10_000

/** Settings → Stock: the channel's low-stock threshold used by the storefront bucket and reports. */
export function LowStockThresholdForm() {
  const query = useQuery(rpc.admin.stock.settings.get.queryOptions())

  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-24 w-full" />

  return (
    <LowStockThresholdFields
      key={query.data.lowStockThreshold}
      lowStockThreshold={query.data.lowStockThreshold}
    />
  )
}

function LowStockThresholdFields({ lowStockThreshold }: { lowStockThreshold: number }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canSave = can("settings:write")
  const [value, setValue] = useState(String(lowStockThreshold))

  const threshold = Number(value)
  const invalid =
    value.trim() === "" ||
    !Number.isInteger(threshold) ||
    threshold < 0 ||
    threshold > MAX_LOW_STOCK_THRESHOLD

  const save = useMutation({
    mutationFn: () => rpc.admin.stock.settings.update({ lowStockThreshold: threshold }),
    onSuccess: () => {
      toast.success("Low-stock threshold saved")
      void queryClient.invalidateQueries({ queryKey: rpc.admin.stock.settings.get.key() })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!invalid) save.mutate()
  }

  return (
    <form className="flex max-w-lg flex-col gap-3" onSubmit={submit} noValidate>
      <fieldset className="flex flex-col gap-3" disabled={!canSave}>
        <div className="flex flex-col gap-1">
          <Label htmlFor="low-stock-threshold">Low-stock threshold</Label>
          <Input
            id="low-stock-threshold"
            inputMode="numeric"
            value={value}
            aria-invalid={invalid ? true : undefined}
            aria-describedby={invalid ? "low-stock-threshold-error" : undefined}
            onChange={(event) => setValue(event.target.value)}
          />
          <Text size="small" className="text-muted-foreground">
            Variants at or below this quantity are marked low in this channel.
          </Text>
          {invalid ? (
            <Hint id="low-stock-threshold-error" variant="error">
              Enter a whole number from 0 to {MAX_LOW_STOCK_THRESHOLD}.
            </Hint>
          ) : null}
        </div>
      </fieldset>
      {canSave ? (
        <div className="flex justify-end">
          <Button type="submit" isLoading={save.isPending} disabled={invalid}>
            Save
          </Button>
        </div>
      ) : null}
    </form>
  )
}
