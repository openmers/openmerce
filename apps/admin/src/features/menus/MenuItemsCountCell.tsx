import { Skeleton, Text } from "@openmers/ui"
import { useQuery } from "@tanstack/react-query"
import { orpc } from "../../lib/api"
import { countNodes } from "./menuTree"

/** The list response has no item count, so the cell reads the detail tree. */
export function MenuItemsCountCell({ handle }: { handle: string }) {
  const query = useQuery(orpc.admin.menus.get.queryOptions({ input: { handle } }))
  if (query.isPending) return <Skeleton className="h-5 w-8" />
  if (query.error || !query.data) {
    return (
      <Text size="small" className="text-fg-muted">
        —
      </Text>
    )
  }
  return (
    <Text size="small" className="tabular-nums">
      {countNodes(query.data.items)}
    </Text>
  )
}
