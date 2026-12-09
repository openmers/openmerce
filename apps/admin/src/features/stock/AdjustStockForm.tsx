import {
  Alert,
  Button,
  Hint,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
} from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import type { StockLevel } from "./stockForm"

/** Signed manual adjustment at one location; the contract has no reason field. */
export function AdjustStockForm({
  variantPublicId,
  levels,
}: {
  variantPublicId: string
  levels: StockLevel[]
}) {
  const queryClient = useQueryClient()
  const [location, setLocation] = useState("")
  const [delta, setDelta] = useState("")
  const [error, setError] = useState<string | null>(null)

  const selected = location || levels[0]?.location || ""
  const adjust = useMutation({
    mutationFn: (value: number) =>
      api.admin.stock.levels.adjust({
        variantPublicId,
        locationPublicId: selected,
        delta: value,
      }),
    onSuccess: () => {
      toast.success("Stock adjusted")
      setDelta("")
      setError(null)
      void queryClient.invalidateQueries({
        queryKey: orpc.admin.stock.levels.get.key({ input: { variantPublicId } }),
      })
    },
    onError: (failure) => setError(toApiError(failure).message),
  })

  const parsed = Number(delta)
  const valid = delta.trim() !== "" && Number.isInteger(parsed) && parsed !== 0

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!valid || selected === "") return
    adjust.mutate(parsed)
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
      {error ? <Alert variant="error">{error}</Alert> : null}
      <div className="flex flex-col gap-1">
        <Label id="adjust-location-label">Location</Label>
        <Select value={selected} onValueChange={setLocation}>
          <SelectTrigger aria-labelledby="adjust-location-label">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {levels.map((level) => (
              <SelectItem key={level.location} value={level.location}>
                {level.location}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="stock-delta">Delta</Label>
        <Input
          id="stock-delta"
          type="number"
          value={delta}
          placeholder="e.g. 10 or -3"
          onChange={(event) => setDelta(event.target.value)}
        />
        {delta.trim() !== "" && !valid ? (
          <Hint variant="error">Enter a whole number other than zero.</Hint>
        ) : null}
      </div>
      <div>
        <Button type="submit" isLoading={adjust.isPending} disabled={!valid || selected === ""}>
          Adjust stock
        </Button>
      </div>
    </form>
  )
}
