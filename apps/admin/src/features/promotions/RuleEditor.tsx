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
  Switch,
  Text,
} from "@openmers/ui"
import { emptyRule, findDef, type RuleDef, type RuleForm } from "./promotionsRules"

type Props = {
  title: string
  addLabel: string
  defs: RuleDef[]
  rules: RuleForm[]
  disabled: boolean
  error?: string
  onChange: (rules: RuleForm[]) => void
}

function RuleFields({
  def,
  rule,
  disabled,
  onChange,
}: {
  def: RuleDef
  rule: RuleForm
  disabled: boolean
  onChange: (rule: RuleForm) => void
}) {
  function setArg(name: string, value: string | boolean) {
    onChange({ ...rule, args: { ...rule.args, [name]: value } })
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {def.fields.map((field) => {
        const id = `rule-${rule.id}-${field.name}`
        const value = rule.args[field.name]
        return (
          <div key={field.name} className="flex flex-col gap-1">
            <Label htmlFor={id}>{field.label}</Label>
            {field.kind === "bool" ? (
              <Switch
                id={id}
                checked={value === true}
                disabled={disabled}
                aria-label={field.label}
                onCheckedChange={(checked) => setArg(field.name, checked)}
              />
            ) : (
              <Input
                id={id}
                inputMode={field.kind === "intList" ? "text" : "numeric"}
                value={typeof value === "string" ? value : ""}
                disabled={disabled}
                onChange={(event) => setArg(field.name, event.target.value)}
              />
            )}
            {field.hint ? <Hint>{field.hint}</Hint> : null}
          </div>
        )
      })}
    </div>
  )
}

/** Edits a list of condition or action rules with structured fields from the operation registry. */
export function RuleEditor({ title, addLabel, defs, rules, disabled, error, onChange }: Props) {
  function add(code: string) {
    const def = findDef(defs, code)
    if (def) onChange([...rules, emptyRule(def)])
  }

  function replace(index: number, next: RuleForm) {
    onChange(rules.map((rule, at) => (at === index ? next : rule)))
  }

  return (
    <fieldset className="flex flex-col gap-3" disabled={disabled}>
      <legend className="txt-compact-small-plus text-foreground">{title}</legend>
      {rules.length === 0 ? (
        <Text size="small" className="text-muted-foreground">
          No rules yet.
        </Text>
      ) : null}
      {rules.map((rule, index) => {
        const def = findDef(defs, rule.code)
        if (!def) return null
        return (
          <div key={rule.id} className="flex flex-col gap-3 rounded-lg border bg-card p-3">
            <div className="flex items-end gap-2">
              <div className="flex flex-1 flex-col gap-1">
                <Label htmlFor={`rule-${rule.id}-code`}>{title} type</Label>
                <Select
                  value={rule.code}
                  disabled={disabled}
                  onValueChange={(code) => {
                    const nextDef = findDef(defs, code)
                    if (nextDef) replace(index, emptyRule(nextDef))
                  }}
                >
                  <SelectTrigger id={`rule-${rule.id}-code`} aria-label={`${title} type`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {defs.map((option) => (
                      <SelectItem key={option.code} value={option.code}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {disabled ? null : (
                <Button
                  type="button"
                  size="small"
                  variant="secondary"
                  aria-label={`Remove ${def.label} rule`}
                  onClick={() => onChange(rules.filter((_, at) => at !== index))}
                >
                  Remove
                </Button>
              )}
            </div>
            <Text size="small" className="text-muted-foreground">
              {def.description}
            </Text>
            <RuleFields
              def={def}
              rule={rule}
              disabled={disabled}
              onChange={(next) => replace(index, next)}
            />
          </div>
        )
      })}
      {error ? (
        <Hint variant="error" aria-live="polite">
          {error}
        </Hint>
      ) : null}
      {disabled ? null : (
        <div className="flex flex-col gap-1">
          <Label htmlFor={`rule-add-${title}`}>{addLabel}</Label>
          <Select value="" onValueChange={add} disabled={disabled}>
            <SelectTrigger
              id={`rule-add-${title}`}
              aria-label={addLabel}
              className="w-fit min-w-48"
            >
              <SelectValue placeholder={addLabel} />
            </SelectTrigger>
            <SelectContent>
              {defs.map((def) => (
                <SelectItem key={def.code} value={def.code}>
                  {def.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </fieldset>
  )
}
