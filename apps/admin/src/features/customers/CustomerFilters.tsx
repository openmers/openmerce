import { Alert, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@openmers/ui"
import { useQuery } from "@tanstack/react-query"
import { rpc } from "../../lib/api"
import { statusLabel } from "../../lib/statusLabel"

// Leading space: tags are trimmed, so no real tag can collide with the "all" sentinel.
const ALL = " all"
const STATES = ["active", "disabled", "anonymized"] as const
export type CustomerState = (typeof STATES)[number]

const tagsInput = {}

/** Status and tag filters for the customer list; the tag options come from the channel tag list. */
export function CustomerFilters(props: {
  state: CustomerState | undefined
  tag: string | undefined
  onStateChange: (state: CustomerState | undefined) => void
  onTagChange: (tag: string | undefined) => void
}) {
  const tags = useQuery(rpc.admin.customers.tags.list.queryOptions({ input: tagsInput }))
  return (
    <>
      <Select
        size="small"
        value={props.state ?? ALL}
        onValueChange={(value) =>
          props.onStateChange(value === ALL ? undefined : (value as CustomerState))
        }
      >
        <SelectTrigger aria-label="Status filter" className="w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All statuses</SelectItem>
          {STATES.map((value) => (
            <SelectItem key={value} value={value}>
              {statusLabel(value)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        size="small"
        value={props.tag ?? ALL}
        onValueChange={(value) => props.onTagChange(value === ALL ? undefined : value)}
      >
        <SelectTrigger aria-label="Tag filter" className="w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All tags</SelectItem>
          {(tags.data?.items ?? []).map((item) => (
            <SelectItem key={item.tag} value={item.tag}>
              {item.tag}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {tags.error ? (
        <Alert variant="warning" className="w-full">
          Could not load tags for the filter.
        </Alert>
      ) : null}
    </>
  )
}
