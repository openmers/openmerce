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
import {
  buildCreate,
  emptyPriceList,
  type FieldErrors,
  type PriceListType,
  type PriceListValues,
  priceListTypes,
} from "./priceForm"

const typeLabels: Record<PriceListType, string> = {
  base: "Base",
  sale: "Sale",
  contract: "Contract",
}

function FieldError({ name, errors }: { name: keyof PriceListValues; errors: FieldErrors }) {
  const error = errors[name]
  if (!error) return null
  return (
    <Hint id={`${name}-error`} variant="error">
      {error}
    </Hint>
  )
}

/** Create a price list; `currency` and `type` cannot be changed after creation. */
export function CreatePriceListDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [values, setValues] = useState<PriceListValues>(emptyPriceList)
  const [errors, setErrors] = useState<FieldErrors>({})
  const create = useMutation({
    mutationFn: (input: ReturnType<typeof buildCreate>["input"]) =>
      api.admin.priceLists.create(input),
    onSuccess: () => {
      toast.success("Price list created")
      void queryClient.invalidateQueries({ queryKey: orpc.admin.priceLists.key() })
      setValues(emptyPriceList)
      setErrors({})
      onOpenChange(false)
    },
    onError: (failure) => setErrors({ form: toApiError(failure).message }),
  })

  const set = <K extends keyof PriceListValues>(name: K, value: PriceListValues[K]) =>
    setValues((current) => ({ ...current, [name]: value }))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const built = buildCreate(values)
    setErrors(built.errors)
    if (Object.keys(built.errors).length > 0) return
    create.mutate(built.input)
  }

  return (
    <FocusModal
      open={open}
      onOpenChange={(next) => {
        if (!next) setErrors({})
        onOpenChange(next)
      }}
    >
      <FocusModalContent>
        <form onSubmit={submit} noValidate>
          <FocusModalHeader>
            <FocusModalTitle>Create price list</FocusModalTitle>
          </FocusModalHeader>
          <FocusModalBody className="flex flex-col gap-3">
            {errors.form ? <Alert variant="error">{errors.form}</Alert> : null}
            <div className="flex flex-col gap-1">
              <Label htmlFor="price-list-name">Name</Label>
              <Input
                id="price-list-name"
                value={values.name}
                aria-invalid={errors.name ? true : undefined}
                onChange={(event) => set("name", event.target.value)}
              />
              <FieldError name="name" errors={errors} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="price-list-currency">Currency</Label>
              <Input
                id="price-list-currency"
                value={values.currency}
                placeholder="USD"
                maxLength={3}
                aria-invalid={errors.currency ? true : undefined}
                onChange={(event) => set("currency", event.target.value.toUpperCase())}
              />
              {errors.currency ? (
                <FieldError name="currency" errors={errors} />
              ) : (
                <Hint>Three-letter code. Cannot be changed later.</Hint>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <Label id="price-list-type-label">Type</Label>
              <Select
                value={values.type}
                onValueChange={(value) => set("type", value as PriceListType)}
              >
                <SelectTrigger aria-labelledby="price-list-type-label">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {priceListTypes.map((type) => (
                    <SelectItem key={type} value={type}>
                      {typeLabels[type]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Hint>Cannot be changed later.</Hint>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="price-list-priority">Priority</Label>
              <Input
                id="price-list-priority"
                inputMode="numeric"
                value={values.priority}
                aria-invalid={errors.priority ? true : undefined}
                onChange={(event) => set("priority", event.target.value)}
              />
              <FieldError name="priority" errors={errors} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="price-list-starts-at">Starts at</Label>
              <Input
                id="price-list-starts-at"
                type="datetime-local"
                value={values.startsAt}
                aria-invalid={errors.startsAt ? true : undefined}
                onChange={(event) => set("startsAt", event.target.value)}
              />
              <FieldError name="startsAt" errors={errors} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="price-list-ends-at">Ends at</Label>
              <Input
                id="price-list-ends-at"
                type="datetime-local"
                value={values.endsAt}
                aria-invalid={errors.endsAt ? true : undefined}
                onChange={(event) => set("endsAt", event.target.value)}
              />
              <FieldError name="endsAt" errors={errors} />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="price-list-includes-tax"
                checked={values.includesTax}
                onCheckedChange={(checked) => set("includesTax", checked)}
              />
              <Label htmlFor="price-list-includes-tax">Prices include tax</Label>
            </div>
          </FocusModalBody>
          <FocusModalFooter>
            <FocusModalClose asChild>
              <Button type="button" variant="secondary" disabled={create.isPending}>
                Cancel
              </Button>
            </FocusModalClose>
            <Button type="submit" isLoading={create.isPending}>
              Create price list
            </Button>
          </FocusModalFooter>
        </form>
      </FocusModalContent>
    </FocusModal>
  )
}
