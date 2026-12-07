import {
  Hint,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
} from "@openmers/ui"
import {
  emptyHandlerArgs,
  findHandler,
  HANDLER_DEFS,
  type HandlerDef,
  type HandlerFieldDef,
  type HandlerForm,
} from "./paymentHandlers"

function setField(form: HandlerForm, name: string, value: string): HandlerForm {
  return { ...form, [name]: value }
}

function FieldInput({
  field,
  form,
  disabled,
  onChange,
}: {
  field: HandlerFieldDef
  form: HandlerForm
  disabled: boolean
  onChange: (form: HandlerForm) => void
}) {
  const id = `handler-${field.name}`
  const value = form[field.name] ?? ""
  const numeric = field.kind === "int" || field.kind === "optionalInt"
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{field.label}</Label>
      <Input
        id={id}
        inputMode={numeric ? "numeric" : "text"}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(setField(form, field.name, event.target.value))}
      />
      {field.hint ? <Hint>{field.hint}</Hint> : null}
    </div>
  )
}

/** Handler type plus its structured argument fields, mirrored from the core handler schemas. */
export function PaymentHandlerEditor({
  code,
  form,
  disabled,
  error,
  onChange,
}: {
  code: string
  form: HandlerForm
  disabled: boolean
  error?: string
  onChange: (code: string, form: HandlerForm) => void
}) {
  const def: HandlerDef | undefined = findHandler(code)

  function changeCode(next: string) {
    const nextDef = findHandler(next)
    onChange(next, nextDef ? emptyHandlerArgs(nextDef) : form)
  }

  return (
    <fieldset className="flex flex-col gap-3" disabled={disabled}>
      <legend className="txt-compact-small-plus text-foreground">Handler</legend>
      <div className="flex max-w-sm flex-col gap-1">
        <Label htmlFor="handler-code">Handler type</Label>
        <Select value={code} disabled={disabled} onValueChange={changeCode}>
          <SelectTrigger id="handler-code" aria-label="Handler type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {def ? null : (
              <SelectItem value={code} disabled>
                {code}
              </SelectItem>
            )}
            {HANDLER_DEFS.map((option) => (
              <SelectItem key={option.code} value={option.code}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {def ? (
        <Text size="small" className="text-muted-foreground">
          {def.description}
        </Text>
      ) : (
        <Text size="small" className="text-muted-foreground">
          This stored handler is not built in; its existing arguments are left unchanged.
        </Text>
      )}
      {def ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {def.fields.map((field) => (
            <FieldInput
              key={field.name}
              field={field}
              form={form}
              disabled={disabled}
              onChange={(next) => onChange(code, next)}
            />
          ))}
        </div>
      ) : null}
      {error ? (
        <Hint variant="error" aria-live="polite">
          {error}
        </Hint>
      ) : null}
    </fieldset>
  )
}
