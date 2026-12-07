import { Alert, Button, Container, Hint, Input, Label, Switch } from "@openmers/ui"
import type { FormEvent, ReactNode } from "react"
import { type ChannelOption, ChannelsField } from "../channels/ChannelsField"
import type { FieldErrors, PromotionField, PromotionFormValues } from "./promotionsForm"
import { ACTION_DEFS, CONDITION_DEFS } from "./promotionsRules"
import { RuleEditor } from "./RuleEditor"

type TextField = {
  name:
    | "name"
    | "couponCode"
    | "startsAt"
    | "endsAt"
    | "priority"
    | "usageLimit"
    | "perCustomerLimit"
  label: string
  type?: string
  hint?: string
}

const textFields: TextField[] = [
  { name: "name", label: "Name" },
  { name: "couponCode", label: "Coupon code" },
  { name: "startsAt", label: "Starts at", type: "datetime-local" },
  { name: "endsAt", label: "Ends at", type: "datetime-local" },
  { name: "priority", label: "Priority", type: "number", hint: "Higher runs first." },
  { name: "usageLimit", label: "Usage limit", type: "number", hint: "Empty means unlimited." },
  {
    name: "perCustomerLimit",
    label: "Per-customer limit",
    type: "number",
    hint: "Empty means unlimited.",
  },
]

const toggles: { name: "enabled" | "stackable" | "applyToContract"; label: string }[] = [
  { name: "enabled", label: "Enabled" },
  { name: "stackable", label: "Stackable" },
  { name: "applyToContract", label: "Apply to contract prices" },
]

function FieldError({ name, errors }: { name: PromotionField; errors: FieldErrors }) {
  const error = errors[name]
  if (!error) return null
  return (
    <Hint id={`${name}-error`} variant="error">
      {error}
    </Hint>
  )
}

/** Controlled promotion fields; the caller validates with the contract schemas. */
export function PromotionForm({
  mode,
  values,
  errors,
  canSave,
  pending,
  onChange,
  onSubmit,
  channels,
  children,
}: {
  mode: "create" | "edit"
  values: PromotionFormValues
  errors: FieldErrors
  canSave: boolean
  pending: boolean
  onChange: (values: PromotionFormValues) => void
  onSubmit: () => void
  /** Omitted when the admin cannot list channels; the section is then hidden. */
  channels?: ChannelOption[]
  children?: ReactNode
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit()
  }

  return (
    <Container>
      <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
        {errors.form ? <Alert variant="error">{errors.form}</Alert> : null}
        <fieldset className="flex flex-col gap-3" disabled={!canSave}>
          {textFields.map((field) => {
            const error = errors[field.name]
            return (
              <div key={field.name} className="flex flex-col gap-1">
                <Label htmlFor={field.name}>{field.label}</Label>
                <Input
                  id={field.name}
                  type={field.type}
                  value={values[field.name]}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${field.name}-error` : undefined}
                  onChange={(event) => onChange({ ...values, [field.name]: event.target.value })}
                />
                {error ? <FieldError name={field.name} errors={errors} /> : null}
                {!error && field.hint ? <Hint>{field.hint}</Hint> : null}
              </div>
            )
          })}
          <div className="flex flex-wrap gap-6">
            {toggles.map((toggle) => (
              <div key={toggle.name} className="flex items-center gap-2">
                <Switch
                  id={toggle.name}
                  checked={values[toggle.name]}
                  aria-label={toggle.label}
                  onCheckedChange={(checked) => onChange({ ...values, [toggle.name]: checked })}
                />
                <Label htmlFor={toggle.name}>{toggle.label}</Label>
              </div>
            ))}
          </div>
        </fieldset>

        <RuleEditor
          title="Conditions"
          addLabel="Add condition"
          defs={CONDITION_DEFS}
          rules={values.conditions}
          disabled={!canSave}
          error={errors.conditions}
          onChange={(conditions) => onChange({ ...values, conditions })}
        />
        <RuleEditor
          title="Actions"
          addLabel="Add action"
          defs={ACTION_DEFS}
          rules={values.actions}
          disabled={!canSave}
          error={errors.actions}
          onChange={(actions) => onChange({ ...values, actions })}
        />
        {channels ? (
          <ChannelsField
            channels={channels}
            value={values.channelIds}
            noun="promotion"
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
