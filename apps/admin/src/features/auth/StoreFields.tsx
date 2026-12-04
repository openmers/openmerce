import {
  Heading,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@openmers/ui"
import { useState } from "react"

const currencies = ["USD", "EUR", "TRY", "GBP"]
const languages = [
  { value: "en", label: "English" },
  { value: "tr", label: "Türkçe" },
]
const countries = [
  { value: "TR", label: "Türkiye" },
  { value: "DE", label: "Germany" },
  { value: "GB", label: "United Kingdom" },
  { value: "FR", label: "France" },
  { value: "NL", label: "Netherlands" },
  { value: "US", label: "United States" },
  { value: "ZZ", label: "Other" },
]
/** Countries whose preset prices include tax; the checkbox default follows the selection. */
const taxIncluded = new Set(["TR", "DE", "GB", "FR", "NL"])

function timezones(browser: string): string[] {
  // `supportedValuesOf` omits aliases such as `UTC` in some engines, so both are added explicitly.
  return [...new Set([browser, "UTC", ...Intl.supportedValuesOf("timeZone")])]
}

function StoreSelect({
  name,
  label,
  defaultValue,
  value,
  onValueChange,
  options,
}: {
  name: string
  label: string
  defaultValue?: string
  value?: string
  onValueChange?: (value: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <div className="flex flex-col gap-1">
      <Label id={`${name}-label`}>{label}</Label>
      <Select name={name} defaultValue={defaultValue} value={value} onValueChange={onValueChange}>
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

/** Setup step 2: the default channel's store fields; step 3's country/tax fields are posted with the form. */
export function StoreFields() {
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const [country, setCountry] = useState("US")
  const [pricesIncludeTax, setPricesIncludeTax] = useState(false)

  function pickCountry(next: string) {
    setCountry(next)
    setPricesIncludeTax(taxIncluded.has(next))
  }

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
      <StoreSelect
        name="country"
        label="Country"
        value={country}
        onValueChange={pickCountry}
        options={countries}
      />
      <div className="flex items-center gap-2">
        <Switch
          id="pricesIncludeTax"
          name="pricesIncludeTax"
          value="true"
          checked={pricesIncludeTax}
          onCheckedChange={setPricesIncludeTax}
        />
        <Label htmlFor="pricesIncludeTax">Prices include tax</Label>
      </div>
    </div>
  )
}
