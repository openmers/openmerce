import {
  Alert,
  Button,
  Checkbox,
  FocusModal,
  FocusModalBody,
  FocusModalClose,
  FocusModalContent,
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
import {
  buildUpdate,
  type FieldErrors,
  type PriceList,
  type PriceListValues,
  toValues,
} from "./priceForm"

/** Edit the mutable fields of a list; currency and type stay read-only (immutable). */
export function EditPriceListDialog({ list, onClose }: { list: PriceList; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [values, setValues] = useState<PriceListValues>(() => toValues(list))
  const [errors, setErrors] = useState<FieldErrors>({})
  const save = useMutation({
    mutationFn: (input: ReturnType<typeof buildUpdate>["input"]) =>
      api.admin.priceLists.update(input),
    onSuccess: () => {
      toast.success("Price list saved")
      void queryClient.invalidateQueries({ queryKey: orpc.admin.priceLists.key() })
      onClose()
    },
    onError: (failure) => setErrors({ form: toApiError(failure).message }),
  })

  const set = <K extends keyof PriceListValues>(name: K, value: PriceListValues[K]) =>
    setValues((current) => ({ ...current, [name]: value }))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const built = buildUpdate(list, values)
    setErrors(built.errors)
    if (Object.keys(built.errors).length > 0) return
    save.mutate(built.input)
  }

  return (
    <FocusModal open onOpenChange={(next) => (next ? undefined : onClose())}>
      <FocusModalContent>
        <form onSubmit={submit} noValidate>
          <FocusModalHeader>
            <FocusModalTitle>Edit price list</FocusModalTitle>
          </FocusModalHeader>
          <FocusModalBody className="flex flex-col gap-3">
            {errors.form ? <Alert variant="error">{errors.form}</Alert> : null}
            <div className="flex flex-col gap-1">
              <Label htmlFor="edit-price-list-name">Name</Label>
              <Input
                id="edit-price-list-name"
                value={values.name}
                aria-invalid={errors.name ? true : undefined}
                onChange={(event) => set("name", event.target.value)}
              />
              {errors.name ? <Hint variant="error">{errors.name}</Hint> : null}
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="edit-price-list-currency">Currency</Label>
              <Input id="edit-price-list-currency" value={values.currency} disabled readOnly />
              <Hint>Currency cannot be changed after creation.</Hint>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="edit-price-list-priority">Priority</Label>
              <Input
                id="edit-price-list-priority"
                inputMode="numeric"
                value={values.priority}
                aria-invalid={errors.priority ? true : undefined}
                onChange={(event) => set("priority", event.target.value)}
              />
              {errors.priority ? <Hint variant="error">{errors.priority}</Hint> : null}
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="edit-price-list-starts-at">Starts at</Label>
              <Input
                id="edit-price-list-starts-at"
                type="datetime-local"
                value={values.startsAt}
                aria-invalid={errors.startsAt ? true : undefined}
                onChange={(event) => set("startsAt", event.target.value)}
              />
              {errors.startsAt ? <Hint variant="error">{errors.startsAt}</Hint> : null}
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="edit-price-list-ends-at">Ends at</Label>
              <Input
                id="edit-price-list-ends-at"
                type="datetime-local"
                value={values.endsAt}
                aria-invalid={errors.endsAt ? true : undefined}
                onChange={(event) => set("endsAt", event.target.value)}
              />
              {errors.endsAt ? <Hint variant="error">{errors.endsAt}</Hint> : null}
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="edit-price-list-includes-tax"
                checked={values.includesTax}
                onCheckedChange={(checked) => set("includesTax", checked)}
              />
              <Label htmlFor="edit-price-list-includes-tax">Prices include tax</Label>
            </div>
          </FocusModalBody>
          <FocusModalFooter>
            <FocusModalClose asChild>
              <Button type="button" variant="secondary" disabled={save.isPending}>
                Cancel
              </Button>
            </FocusModalClose>
            <Button type="submit" isLoading={save.isPending}>
              Save
            </Button>
          </FocusModalFooter>
        </form>
      </FocusModalContent>
    </FocusModal>
  )
}
