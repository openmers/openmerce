import { Alert, Button, Container, Hint, Input, Label, Switch } from "@openmers/ui"
import type { FormEvent, ReactNode } from "react"
import { type ChannelOption, ChannelsField } from "../channels/ChannelsField"
import { PaymentHandlerEditor } from "./PaymentHandlerEditor"
import type { FieldErrors, PaymentField, PaymentFormValues } from "./paymentsForm"

function FieldError({ name, errors }: { name: PaymentField; errors: FieldErrors }) {
  const error = errors[name]
  if (!error) return null
  return (
    <Hint id={`${name}-error`} variant="error">
      {error}
    </Hint>
  )
}

/** Controlled payment method fields; the caller validates against the mirrored schemas. */
export function PaymentMethodForm({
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
  values: PaymentFormValues
  errors: FieldErrors
  canSave: boolean
  pending: boolean
  onChange: (values: PaymentFormValues) => void
  onSubmit: () => void
  /** `undefined` when the admin cannot list channels. */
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
          <div className="flex flex-col gap-1">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              value={values.name}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? "name-error" : undefined}
              onChange={(event) => onChange({ ...values, name: event.target.value })}
            />
            {errors.name ? <FieldError name="name" errors={errors} /> : null}
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="code">Code</Label>
            <Input
              id="code"
              value={values.code}
              readOnly={mode === "edit"}
              disabled={mode === "edit"}
              aria-invalid={errors.code ? true : undefined}
              aria-describedby={errors.code ? "code-error" : undefined}
              onChange={(event) => onChange({ ...values, code: event.target.value })}
            />
            {mode === "edit" ? (
              <Hint>The code identifies the method and cannot be changed.</Hint>
            ) : null}
            {errors.code ? <FieldError name="code" errors={errors} /> : null}
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="position">Position</Label>
            <Input
              id="position"
              inputMode="numeric"
              value={values.position}
              aria-invalid={errors.position ? true : undefined}
              aria-describedby={errors.position ? "position-error" : undefined}
              onChange={(event) => onChange({ ...values, position: event.target.value })}
            />
            {mode === "create" ? <Hint>Empty means 0.</Hint> : null}
            {errors.position ? <FieldError name="position" errors={errors} /> : null}
          </div>
        </fieldset>

        <PaymentHandlerEditor
          code={values.handlerCode}
          form={values.handler}
          disabled={!canSave}
          error={errors.handler}
          onChange={(handlerCode, handler) => onChange({ ...values, handlerCode, handler })}
        />

        <div className="flex items-center gap-2">
          <Switch
            id="enabled"
            checked={values.enabled}
            disabled={!canSave}
            aria-label="Enabled"
            onCheckedChange={(enabled) => onChange({ ...values, enabled })}
          />
          <div className="flex flex-col">
            <Label htmlFor="enabled">Enabled</Label>
            {mode === "create" ? (
              <Hint>New methods start disabled; enable when the details are ready.</Hint>
            ) : null}
          </div>
        </div>

        {channels ? (
          <ChannelsField
            channels={channels}
            value={values.channelIds}
            noun="payment method"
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
