import {
  Alert,
  Button,
  Container,
  Hint,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@openmers/ui"
import type { FormEvent, ReactNode } from "react"
import { type ChannelOption, ChannelsField } from "../channels/ChannelsField"
import { ShippingCalculatorEditor } from "./ShippingCalculatorEditor"
import type { FieldErrors, ShippingField, ShippingFormValues } from "./shippingForm"

const NONE = "__none__"

export type ZoneOption = { id: string; name: string }
export type TaxOption = { code: string; name: string }
export type PickupOption = { publicId: string; name: string }

type SelectFieldProps = {
  id: string
  label: string
  value: string
  placeholder: string
  disabled: boolean
  options: { value: string; label: string }[]
  optionalLabel?: string
  onChange: (value: string) => void
}

function SelectField({
  id,
  label,
  value,
  placeholder,
  disabled,
  options,
  optionalLabel,
  onChange,
}: SelectFieldProps) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value === "" && optionalLabel ? NONE : value}
        disabled={disabled}
        onValueChange={(next) => onChange(next === NONE ? "" : next)}
      >
        <SelectTrigger id={id} aria-label={label}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {optionalLabel ? <SelectItem value={NONE}>{optionalLabel}</SelectItem> : null}
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function FieldError({ name, errors }: { name: ShippingField; errors: FieldErrors }) {
  const error = errors[name]
  if (!error) return null
  return (
    <Hint id={`${name}-error`} variant="error">
      {error}
    </Hint>
  )
}

/** Controlled shipping method fields; the caller validates with the mirrored schemas. */
export function ShippingMethodForm({
  mode,
  values,
  errors,
  canSave,
  pending,
  onChange,
  onSubmit,
  zones,
  taxCategories,
  pickupLocations,
  channels,
  children,
}: {
  mode: "create" | "edit"
  values: ShippingFormValues
  errors: FieldErrors
  canSave: boolean
  pending: boolean
  onChange: (values: ShippingFormValues) => void
  onSubmit: () => void
  /** `undefined` when the admin cannot list zones/tax categories/pickup locations. */
  zones?: ZoneOption[]
  taxCategories?: TaxOption[]
  pickupLocations?: PickupOption[]
  channels?: ChannelOption[]
  children?: ReactNode
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit()
  }

  const nameError = errors.name

  return (
    <Container>
      <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
        {errors.form ? <Alert variant="error">{errors.form}</Alert> : null}
        <fieldset className="flex flex-col gap-3" disabled={!canSave}>
          <div className="flex flex-col gap-1">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              value={values.name}
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? "name-error" : undefined}
              onChange={(event) => onChange({ ...values, name: event.target.value })}
            />
            {nameError ? <FieldError name="name" errors={errors} /> : null}
          </div>

          {zones ? (
            <SelectField
              id="zoneId"
              label="Zone"
              value={values.zoneId}
              placeholder="Select a zone"
              disabled={!canSave}
              optionalLabel="Everywhere"
              options={zones.map((zone) => ({ value: zone.id, label: zone.name }))}
              onChange={(zoneId) => onChange({ ...values, zoneId })}
            />
          ) : (
            <div className="flex flex-col gap-1">
              <Label htmlFor="zoneId">Zone ID</Label>
              <Input
                id="zoneId"
                value={values.zoneId}
                onChange={(event) => onChange({ ...values, zoneId: event.target.value })}
              />
              <Hint>Empty means everywhere.</Hint>
              <FieldError name="zoneId" errors={errors} />
            </div>
          )}

          {taxCategories ? (
            <SelectField
              id="taxCategoryCode"
              label="Tax category"
              value={values.taxCategoryCode}
              placeholder="Select a tax category"
              disabled={!canSave}
              options={taxCategories.map((category) => ({
                value: category.code,
                label: category.name,
              }))}
              onChange={(taxCategoryCode) => onChange({ ...values, taxCategoryCode })}
            />
          ) : (
            <div className="flex flex-col gap-1">
              <Label htmlFor="taxCategoryCode">Tax category code</Label>
              <Input
                id="taxCategoryCode"
                value={values.taxCategoryCode}
                onChange={(event) => onChange({ ...values, taxCategoryCode: event.target.value })}
              />
              <FieldError name="taxCategoryCode" errors={errors} />
            </div>
          )}

          {pickupLocations ? (
            <SelectField
              id="pickupLocationId"
              label="Pickup location"
              value={values.pickupLocationId}
              placeholder="Select a pickup location"
              disabled={!canSave}
              optionalLabel="Not pickup"
              options={pickupLocations.map((location) => ({
                value: location.publicId,
                label: location.name,
              }))}
              onChange={(pickupLocationId) => onChange({ ...values, pickupLocationId })}
            />
          ) : (
            <div className="flex flex-col gap-1">
              <Label htmlFor="pickupLocationId">Pickup location ID</Label>
              <Input
                id="pickupLocationId"
                value={values.pickupLocationId}
                onChange={(event) => onChange({ ...values, pickupLocationId: event.target.value })}
              />
              <Hint>Empty means not a pickup method.</Hint>
              <FieldError name="pickupLocationId" errors={errors} />
            </div>
          )}
        </fieldset>

        <ShippingCalculatorEditor
          code={values.calculatorCode}
          form={values.calculator}
          disabled={!canSave}
          error={errors.calculator}
          onChange={(calculatorCode, calculator) =>
            onChange({ ...values, calculatorCode, calculator })
          }
        />

        {channels ? (
          <ChannelsField
            channels={channels}
            value={values.channelIds}
            noun="shipping method"
            disabled={!canSave}
            error={errors.channelIds}
            onChange={(channelIds) => onChange({ ...values, channelIds })}
          />
        ) : null}

        <div className="flex items-center justify-end gap-2">
          {children}
          {canSave ? (
            <Button type="submit" isLoading={pending}>
              {mode === "create" ? "Create" : "Save"}
            </Button>
          ) : null}
        </div>
      </form>
    </Container>
  )
}
