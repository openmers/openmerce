import {
  Button,
  Checkbox,
  Hint,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Text,
} from "@openmers/ui"
import {
  emptyPersonalizationField,
  PERSONALIZATION_TYPES,
  type PersonalizationFieldType,
  type PersonalizationFieldValues,
  type PersonalizationValues,
  personalizationTypeLabel,
} from "./personalizationForm"

function TypeSelect({
  id,
  value,
  onChange,
}: {
  id: string
  value: PersonalizationFieldType
  onChange: (value: PersonalizationFieldType) => void
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as PersonalizationFieldType)}>
      <SelectTrigger id={id} aria-labelledby={`${id}-label`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {PERSONALIZATION_TYPES.map((type) => (
          <SelectItem key={type} value={type}>
            {personalizationTypeLabel[type]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function FieldRow({
  index,
  field,
  onChange,
  onRemove,
}: {
  index: number
  field: PersonalizationFieldValues
  onChange: (field: PersonalizationFieldValues) => void
  onRemove: () => void
}) {
  const id = `personalization-${index}`
  const update = (patch: Partial<PersonalizationFieldValues>) => onChange({ ...field, ...patch })

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <Text size="small" weight="plus">
          Field {index + 1}
        </Text>
        <Button type="button" variant="transparent" size="small" onClick={onRemove}>
          Remove field
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label id={`${id}-key-label`} htmlFor={`${id}-key`}>
            Key
          </Label>
          <Input
            id={`${id}-key`}
            value={field.key}
            placeholder="engraving"
            onChange={(event) => update({ key: event.target.value })}
          />
          <Hint id={`${id}-key-hint`}>Lowercase letters, digits and underscores.</Hint>
        </div>
        <div className="flex flex-col gap-1">
          <Label id={`${id}-label-label`} htmlFor={`${id}-label`}>
            Label
          </Label>
          <Input
            id={`${id}-label`}
            value={field.label}
            placeholder="Engraving text"
            onChange={(event) => update({ label: event.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label id={`${id}-type-label`} htmlFor={`${id}-type`}>
            Type
          </Label>
          <TypeSelect id={`${id}-type`} value={field.type} onChange={(type) => update({ type })} />
        </div>
        <div className="flex items-end gap-2 pb-1">
          <Checkbox
            id={`${id}-required`}
            checked={field.required}
            onCheckedChange={(required) => update({ required })}
          />
          <Label htmlFor={`${id}-required`}>Required</Label>
        </div>
      </div>
      {field.type === "text" ? (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label id={`${id}-maxLength-label`} htmlFor={`${id}-maxLength`}>
              Max length
            </Label>
            <Input
              id={`${id}-maxLength`}
              type="number"
              min={1}
              max={1000}
              value={field.maxLength}
              onChange={(event) => update({ maxLength: event.target.value })}
            />
          </div>
          <div className="flex items-end gap-2 pb-1">
            <Checkbox
              id={`${id}-multiline`}
              checked={field.multiline}
              onCheckedChange={(multiline) => update({ multiline })}
            />
            <Label htmlFor={`${id}-multiline`}>Multiline</Label>
          </div>
        </div>
      ) : null}
      {field.type === "select" ? (
        <div className="flex flex-col gap-1">
          <Label id={`${id}-options-label`} htmlFor={`${id}-options`}>
            Options
          </Label>
          <Input
            id={`${id}-options`}
            value={field.options}
            placeholder="Small, Medium, Large"
            onChange={(event) => update({ options: event.target.value })}
          />
          <Hint id={`${id}-options-hint`}>Separate options with commas.</Hint>
        </div>
      ) : null}
    </div>
  )
}

/** Product personalization section: one switch plus up to ten editable field rows. */
export function PersonalizationFields({
  value,
  disabled,
  error,
  onChange,
}: {
  value: PersonalizationValues
  disabled: boolean
  error?: string
  onChange: (value: PersonalizationValues) => void
}) {
  const updateField = (index: number, field: PersonalizationFieldValues) => {
    onChange({ ...value, fields: value.fields.map((row, i) => (i === index ? field : row)) })
  }
  const removeField = (index: number) => {
    onChange({ ...value, fields: value.fields.filter((_, i) => i !== index) })
  }
  const addField = () => {
    onChange({ ...value, fields: [...value.fields, emptyPersonalizationField()] })
  }

  return (
    <fieldset className="flex flex-col gap-3" disabled={disabled}>
      <legend className="txt-compact-small-plus text-foreground">Personalization</legend>
      <Text size="small" className="text-muted-foreground">
        Ask the customer for extra input when ordering this product.
      </Text>
      <div className="flex items-center gap-2">
        <Switch
          id="personalization-enabled"
          checked={value.enabled}
          onCheckedChange={(enabled) => onChange({ ...value, enabled })}
        />
        <Label htmlFor="personalization-enabled">Enable personalization</Label>
      </div>
      {error ? <Hint variant="error">{error}</Hint> : null}
      {value.enabled ? (
        <div className="flex flex-col gap-3">
          {value.fields.map((field, index) => (
            <FieldRow
              key={field.id}
              index={index}
              field={field}
              onChange={(next) => updateField(index, next)}
              onRemove={() => removeField(index)}
            />
          ))}
          <div>
            <Button
              type="button"
              variant="secondary"
              size="small"
              onClick={addField}
              disabled={value.fields.length >= 10}
            >
              Add field
            </Button>
          </div>
        </div>
      ) : null}
    </fieldset>
  )
}
