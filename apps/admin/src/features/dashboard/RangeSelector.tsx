import {
  DatePicker,
  fromDateValue,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
  toDateValue,
} from "@openmers/ui"
import { type DayRange, type RangePreset, shiftDay } from "./reportMath"

const PRESETS: { value: RangePreset; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last7", label: "Last 7 days" },
  { value: "last30", label: "Last 30 days" },
  { value: "custom", label: "Custom range" },
]

/** Preset picker plus two date fields for a custom range; the parent owns the selected values. */
export function RangeSelector({
  preset,
  onPreset,
  custom,
  onCustom,
  today,
}: {
  preset: RangePreset
  onPreset: (preset: RangePreset) => void
  custom: DayRange
  onCustom: (range: DayRange) => void
  today: string
}) {
  const from = custom.from || shiftDay(today, -6)
  const to = custom.to || today

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-1">
        <Text size="small" className="text-muted-foreground">
          Date range
        </Text>
        <Select value={preset} onValueChange={(value) => onPreset(value as RangePreset)}>
          <SelectTrigger aria-label="Date range" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PRESETS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {preset === "custom" ? (
        <>
          <div className="flex flex-col gap-1">
            <Text size="small" className="text-muted-foreground">
              From
            </Text>
            <DatePicker
              aria-label="From day"
              value={toDateValue(from, "day")}
              onValueChange={(value) => {
                const day = fromDateValue(value)?.slice(0, 10)
                if (day) onCustom({ ...custom, from: day })
              }}
              size="small"
              className="w-44"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Text size="small" className="text-muted-foreground">
              To
            </Text>
            <DatePicker
              aria-label="To day"
              value={toDateValue(to, "day")}
              onValueChange={(value) => {
                const day = fromDateValue(value)?.slice(0, 10)
                if (day) onCustom({ ...custom, to: day })
              }}
              size="small"
              className="w-44"
            />
          </div>
        </>
      ) : null}
    </div>
  )
}
