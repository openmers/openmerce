import {
  Heading,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@openmers/ui"

const currencies = ["USD", "EUR", "TRY", "GBP"]
const languages = [
  { value: "en", label: "English" },
  { value: "tr", label: "Türkçe" },
]

function timezones(browser: string): string[] {
  // `supportedValuesOf` omits aliases such as `UTC` in some engines, so both are added explicitly.
  return [...new Set([browser, "UTC", ...Intl.supportedValuesOf("timeZone")])]
}

function StoreSelect({
  name,
  label,
  defaultValue,
  options,
}: {
  name: string
  label: string
  defaultValue: string
  options: { value: string; label: string }[]
}) {
  return (
    <div className="flex flex-col gap-1">
      <Label id={`${name}-label`}>{label}</Label>
      <Select name={name} defaultValue={defaultValue}>
        <SelectTrigger aria-labelledby={`${name}-label`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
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

/** Setup step 2: the default channel's currency, language and timezone (posted with the form). */
export function StoreFields() {
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return (
    <div className="flex flex-col gap-3">
      <Heading level="h3">Store</Heading>
      <StoreSelect
        name="currency"
        label="Currency"
        defaultValue="USD"
        options={currencies.map((c) => ({ value: c, label: c }))}
      />
      <StoreSelect name="lang" label="Language" defaultValue="en" options={languages} />
      <StoreSelect
        name="timezone"
        label="Timezone"
        defaultValue={browserZone}
        options={timezones(browserZone).map((tz) => ({ value: tz, label: tz }))}
      />
    </div>
  )
}
