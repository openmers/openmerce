import {
  Alert,
  Button,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
} from "@openmers/ui"
import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { useCursorPages } from "../../lib/useCursorPages"

const PAGE_SIZE = 25

type NoPriceItem = {
  variantPublicId: string
  sku: string
  productPublicId: string
}

/**
 * Active variants without a row in the channel's default price list. `useCursorPages` drives the
 * cursor; "Load more" appends the next page, keeping the previously loaded rows on screen.
 */
export function NoPriceVariantsSection({ priceListId }: { priceListId?: string }) {
  const pages = useCursorPages(PAGE_SIZE)
  const [items, setItems] = useState<NoPriceItem[]>([])
  const query = useQuery(
    orpc.admin.prices.noPrice.queryOptions({
      input: { cursor: pages.cursor, limit: PAGE_SIZE },
    }),
  )

  useEffect(() => {
    if (!query.data) return
    setItems((current) => {
      const known = new Set(current.map((item) => item.variantPublicId))
      const added = query.data.items.filter((item) => !known.has(item.variantPublicId))
      return added.length > 0 ? [...current, ...added] : current
    })
  }, [query.data])

  const nextCursor = query.data?.nextCursor ?? null
  const loadMore = () => {
    if (!nextCursor) return
    pages.pagination(nextCursor).onPaginationChange({ pageIndex: Number.MAX_SAFE_INTEGER })
  }

  return (
    <div className="mx-6 flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <Text className="font-medium">Variants without a price</Text>
        <Text size="small" className="text-fg-muted">
          {items.length}
          {nextCursor ? "+" : ""} in the default price list
        </Text>
      </div>
      {query.error ? (
        <Alert variant="error">{toApiError(query.error).message}</Alert>
      ) : !query.data && items.length === 0 ? (
        <Skeleton className="h-16" />
      ) : items.length === 0 ? (
        <Text size="small" className="text-fg-muted">
          Every active variant has a price.
        </Text>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHeaderCell>SKU</TableHeaderCell>
              <TableHeaderCell>Product</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.variantPublicId}>
                <TableCell>
                  {priceListId ? (
                    <Link
                      to="/settings/prices/$priceListId"
                      params={{ priceListId }}
                      className="hover:underline"
                    >
                      {item.sku}
                    </Link>
                  ) : (
                    item.sku
                  )}
                </TableCell>
                <TableCell className="tabular-nums text-fg-muted">{item.productPublicId}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {nextCursor ? (
        <Button type="button" size="small" variant="secondary" onClick={loadMore}>
          Load more
        </Button>
      ) : null}
    </div>
  )
}
