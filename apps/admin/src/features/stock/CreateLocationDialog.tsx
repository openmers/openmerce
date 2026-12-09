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
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import {
  type CreateLocationInput,
  emptyLocation,
  type LocationValues,
  toCreateInput,
} from "./stockForm"

type TextField = {
  name: keyof LocationValues
  label: string
  hint?: string
  placeholder?: string
}

const textFields: TextField[] = [
  { name: "name", label: "Name", placeholder: "Main warehouse" },
  { name: "addressLine1", label: "Address line 1" },
  { name: "addressLine2", label: "Address line 2" },
  { name: "city", label: "City" },
  { name: "region", label: "Region" },
  { name: "district", label: "District" },
  { name: "postalCode", label: "Postal code" },
  { name: "countryCode", label: "Country code", hint: "Two-letter ISO code, e.g. TR." },
]

/** Create a warehouse with the exact `admin.stock.locations.create` fields. */
export function CreateLocationDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [values, setValues] = useState<LocationValues>(emptyLocation)
  const [error, setError] = useState<string | null>(null)
  const create = useMutation({
    mutationFn: (input: CreateLocationInput) => api.admin.stock.locations.create(input),
    onSuccess: () => {
      toast.success("Location created")
      void queryClient.invalidateQueries({ queryKey: orpc.admin.stock.locations.key() })
      setValues(emptyLocation)
      setError(null)
      onOpenChange(false)
    },
    onError: (failure) => setError(toApiError(failure).message),
  })

  const set = (name: keyof LocationValues, value: string | boolean) =>
    setValues((current) => ({ ...current, [name]: value }))

  return (
    <FocusModal
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null)
        onOpenChange(next)
      }}
    >
      <FocusModalContent>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            create.mutate(toCreateInput(values))
          }}
        >
          <FocusModalHeader>
            <FocusModalTitle>Create location</FocusModalTitle>
          </FocusModalHeader>
          <FocusModalBody className="flex flex-col gap-3">
            {error ? <Alert variant="error">{error}</Alert> : null}
            {textFields.map((field) => (
              <div key={field.name} className="flex flex-col gap-1">
                <Label htmlFor={field.name}>{field.label}</Label>
                <Input
                  id={field.name}
                  value={String(values[field.name])}
                  placeholder={field.placeholder}
                  onChange={(event) => set(field.name, event.target.value)}
                />
                {field.hint ? <Hint>{field.hint}</Hint> : null}
              </div>
            ))}
            <div className="flex flex-col gap-1">
              <Label htmlFor="channelPriority">Channel priority</Label>
              <Input
                id="channelPriority"
                inputMode="numeric"
                value={values.channelPriority}
                placeholder="Optional"
                onChange={(event) => set("channelPriority", event.target.value)}
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="active"
                checked={values.active}
                onCheckedChange={(checked) => set("active", checked)}
              />
              <Label htmlFor="active">Active</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="pickupEnabled"
                checked={values.pickupEnabled}
                onCheckedChange={(checked) => set("pickupEnabled", checked)}
              />
              <Label htmlFor="pickupEnabled">Pickup enabled</Label>
            </div>
          </FocusModalBody>
          <FocusModalFooter>
            <FocusModalClose asChild>
              <Button type="button" variant="secondary" disabled={create.isPending}>
                Cancel
              </Button>
            </FocusModalClose>
            <Button type="submit" isLoading={create.isPending}>
              Create location
            </Button>
          </FocusModalFooter>
        </form>
      </FocusModalContent>
    </FocusModal>
  )
}
