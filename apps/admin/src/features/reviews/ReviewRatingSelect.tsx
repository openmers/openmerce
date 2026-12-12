import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@openmers/ui"

const RATINGS = ["5", "4", "3", "2", "1"]
const ANY = "any"

/** Moderation queue rating filter; `undefined` means any rating. */
export function ReviewRatingSelect(props: {
  value: number | undefined
  onChange: (next: number | undefined) => void
}) {
  return (
    <Select
      size="small"
      value={props.value === undefined ? ANY : String(props.value)}
      onValueChange={(value) => props.onChange(value === ANY ? undefined : Number(value))}
    >
      <SelectTrigger aria-label="Rating filter" className="w-32">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ANY}>Any rating</SelectItem>
        {RATINGS.map((value) => (
          <SelectItem key={value} value={value}>
            {value} / 5
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
