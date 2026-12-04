import {
  Button,
  FocusModal,
  FocusModalBody,
  FocusModalClose,
  FocusModalContent,
  FocusModalDescription,
  FocusModalFooter,
  FocusModalHeader,
  FocusModalTitle,
  Hint,
  Input,
  Label,
  toast,
} from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"

export type TaxRateTarget = {
  zoneId: string
  zoneName: string
  categoryCode: string
  categoryName: string
  rateBp: number | undefined
}

/** Percent shown in the input: 550 bp → "5.5", 2000 bp → "20". */
function rateInput(rateBp: number | undefined): string {
  return rateBp === undefined ? "" : String(rateBp / 100)
}

/** Parses "19", "5.5" or "2,1" into basis points; an out-of-range value is null. */
function toBasisPoints(value: string): number | null {
  const normalized = value.trim().replaceAll(",", ".")
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null
  const rateBp = Math.round(Number(normalized) * 100)
  return rateBp >= 0 && rateBp <= 10000 ? rateBp : null
}

const changeMessages = {
  created: "Tax rate created",
  updated: "Tax rate saved",
  deleted: "Tax rate cleared",
  unchanged: "Tax rate unchanged",
} as const

/** Dialog for setting or clearing the customer-group-less rate of one zone and category. */
export function TaxRateDialog({ target, onClose }: { target: TaxRateTarget; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [value, setValue] = useState(() => rateInput(target.rateBp))
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: (rateBp: number | null) =>
      api.admin.tax.rates.set({
        zoneId: target.zoneId,
        categoryCode: target.categoryCode,
        rateBp,
      }),
    onSuccess: (result) => {
      toast.success(changeMessages[result.change])
      void queryClient.invalidateQueries({ queryKey: orpc.admin.tax.categories.key() })
      onClose()
    },
    onError: (failure) => toast.error(toApiError(failure).message),
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const rateBp = toBasisPoints(value)
    if (rateBp === null) {
      setError("Enter a rate between 0 and 100.")
      return
    }
    setError(null)
    save.mutate(rateBp)
  }

  return (
    <FocusModal open onOpenChange={(open) => (open ? undefined : onClose())}>
      <FocusModalContent>
        <FocusModalHeader>
          <FocusModalTitle>
            Edit {target.zoneName} {target.categoryName} rate
          </FocusModalTitle>
        </FocusModalHeader>
        <FocusModalBody>
          <FocusModalDescription>
            Set the tax rate for {target.zoneName} · {target.categoryName}. Use Clear rate to remove
            it.
          </FocusModalDescription>
          <form id="tax-rate-form" className="flex flex-col gap-2" onSubmit={submit} noValidate>
            <Label htmlFor="tax-rate-percent">Rate (%)</Label>
            <Input
              id="tax-rate-percent"
              inputMode="decimal"
              autoFocus
              value={value}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "tax-rate-error" : undefined}
              onChange={(event) => setValue(event.target.value)}
            />
            {error ? (
              <Hint id="tax-rate-error" variant="error">
                {error}
              </Hint>
            ) : (
              <Hint>Percent, e.g. 19 or 5.5.</Hint>
            )}
          </form>
        </FocusModalBody>
        <FocusModalFooter>
          <FocusModalClose asChild>
            <Button type="button" variant="secondary" disabled={save.isPending}>
              Cancel
            </Button>
          </FocusModalClose>
          <Button
            type="button"
            variant="secondary"
            disabled={save.isPending}
            onClick={() => save.mutate(null)}
          >
            Clear rate
          </Button>
          <Button type="submit" form="tax-rate-form" isLoading={save.isPending}>
            Save
          </Button>
        </FocusModalFooter>
      </FocusModalContent>
    </FocusModal>
  )
}
