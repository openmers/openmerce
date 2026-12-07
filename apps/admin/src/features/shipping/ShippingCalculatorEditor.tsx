import {
  Button,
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
  CALCULATOR_DEFS,
  type CalcDef,
  type CalcFieldDef,
  type CalcForm,
  emptyCalculatorArgs,
  emptyTier,
  findCalculator,
  type TierForm,
} from "./shippingCalculators"

function setField(form: CalcForm, name: string, value: CalcForm[string]): CalcForm {
  return { ...form, [name]: value }
}

function TierRows({
  rows,
  disabled,
  onChange,
}: {
  rows: TierForm[]
  disabled: boolean
  onChange: (rows: TierForm[]) => void
}) {
  function replace(index: number, next: TierForm) {
    onChange(rows.map((row, at) => (at === index ? next : row)))
  }

  return (
    <div className="flex flex-col gap-2">
      <Text size="small" className="text-muted-foreground">
        Tiers are matched from the top. Leave the last upper bound empty for no upper limit.
      </Text>
      {rows.map((row, index) => (
        <div key={row.id} className="flex flex-wrap items-end gap-2">
          <div className="flex w-32 flex-col gap-1">
            <Label htmlFor={`tier-${index}-upTo`}>Up to</Label>
            <Input
              id={`tier-${index}-upTo`}
              inputMode="numeric"
              value={row.upTo}
              disabled={disabled}
              onChange={(event) => replace(index, { ...row, upTo: event.target.value })}
            />
          </div>
          <div className="flex w-40 flex-col gap-1">
            <Label htmlFor={`tier-${index}-amount`}>Amount (minor units)</Label>
            <Input
              id={`tier-${index}-amount`}
              inputMode="numeric"
              value={row.amount}
              disabled={disabled}
              onChange={(event) => replace(index, { ...row, amount: event.target.value })}
            />
          </div>
          {disabled ? null : (
            <Button
              type="button"
              size="small"
              variant="secondary"
              aria-label={`Remove tier ${index + 1}`}
              onClick={() => onChange(rows.filter((_, at) => at !== index))}
            >
              Remove
            </Button>
          )}
        </div>
      ))}
      {disabled ? null : (
        <Button
          type="button"
          size="small"
          variant="secondary"
          className="w-fit"
          onClick={() => onChange([...rows, emptyTier()])}
        >
          Add tier
        </Button>
      )}
    </div>
  )
}

function FieldInput({
  field,
  form,
  disabled,
  onChange,
}: {
  field: CalcFieldDef
  form: CalcForm
  disabled: boolean
  onChange: (form: CalcForm) => void
}) {
  const id = `calc-${field.name}`
  const value = form[field.name]
  if (field.kind === "tiers") {
    return (
      <div className="flex flex-col gap-1 sm:col-span-2">
        <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
        <TierRows
          rows={Array.isArray(value) ? value : []}
          disabled={disabled}
          onChange={(rows) => onChange(setField(form, field.name, rows))}
        />
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-1">
      <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
      <Input
        id={id}
        inputMode="numeric"
        value={typeof value === "string" ? value : ""}
        disabled={disabled}
        onChange={(event) => onChange(setField(form, field.name, event.target.value))}
      />
      {field.hint ? <Hint>{field.hint}</Hint> : null}
    </div>
  )
}

function FieldLabel({ htmlFor, children }: { htmlFor: string; children: string }) {
  return <Label htmlFor={htmlFor}>{children}</Label>
}

/** Calculator type plus its structured argument fields, mirrored from the core calculator schemas. */
export function ShippingCalculatorEditor({
  code,
  form,
  disabled,
  error,
  onChange,
}: {
  code: string
  form: CalcForm
  disabled: boolean
  error?: string
  onChange: (code: string, form: CalcForm) => void
}) {
  const def: CalcDef | undefined = findCalculator(code)

  function changeCode(next: string) {
    const nextDef = findCalculator(next)
    onChange(next, nextDef ? emptyCalculatorArgs(nextDef) : {})
  }

  return (
    <fieldset className="flex flex-col gap-3" disabled={disabled}>
      <legend className="txt-compact-small-plus text-foreground">Calculator</legend>
      <div className="flex max-w-sm flex-col gap-1">
        <Label htmlFor="calculator-code">Calculator type</Label>
        <Select value={code} disabled={disabled} onValueChange={changeCode}>
          <SelectTrigger id="calculator-code" aria-label="Calculator type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CALCULATOR_DEFS.map((option) => (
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
      ) : null}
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
