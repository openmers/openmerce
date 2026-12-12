import { Alert, Button, Container, Heading, Input, Skeleton, Text } from "@openmers/ui"
import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { type FormEvent, useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { DuplicatePriceListButton } from "./DuplicatePriceListButton"
import { PriceEntriesTable } from "./PriceEntriesTable"

/** Price list detail: enter variant ids, then edit their amount and compare-at in major units. */
export function PriceListDetailPage({ priceListId }: { priceListId: string }) {
  const { can } = usePermissions()
  const canWrite = can("prices:write")
  const [variantId, setVariantId] = useState("")
  const [variantIds, setVariantIds] = useState<string[]>([])
  const lists = useQuery(rpc.admin.priceLists.list.queryOptions({ input: {} }))
  const prices = useQuery({
    ...rpc.admin.prices.get.queryOptions({
      input: { variantPublicIds: variantIds, priceListPublicIds: [priceListId] },
    }),
    enabled: variantIds.length > 0,
  })
  const list = lists.data?.find((item) => item.publicId === priceListId)

  function addVariant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const id = variantId.trim()
    if (id === "") return
    setVariantIds((current) => (current.includes(id) ? current : [...current, id]))
    setVariantId("")
  }

  return (
    <Container className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Link to="/settings/prices" className="txt-compact-small-plus hover:underline">
          ← Price lists
        </Link>
        <div className="flex items-center justify-between gap-2">
          <Heading level="h2">{list ? list.name : "Price list"}</Heading>
          {list && canWrite && list.type !== "base" ? (
            <DuplicatePriceListButton publicId={list.publicId} />
          ) : null}
        </div>
        {list ? (
          <Text size="small" className="text-fg-muted">
            {list.type} · {list.currency} · {list.status}
            {list.includesTax ? " · includes tax" : ""}
          </Text>
        ) : null}
      </div>
      {lists.error ? (
        <Alert variant="error">{toApiError(lists.error).message}</Alert>
      ) : !lists.data ? (
        <Skeleton className="h-24" />
      ) : !list ? (
        <Alert variant="error">This price list was not found.</Alert>
      ) : (
        <>
          <form className="flex items-end gap-2" onSubmit={addVariant}>
            <Input
              aria-label="Variant ID"
              placeholder="Variant public ID"
              value={variantId}
              onChange={(event) => setVariantId(event.target.value)}
            />
            <Button type="submit" size="small" variant="secondary">
              Add variant
            </Button>
          </form>
          {variantIds.length === 0 ? (
            <Text className="text-fg-muted">Add a variant to view and edit its prices.</Text>
          ) : prices.error ? (
            <Alert variant="error">{toApiError(prices.error).message}</Alert>
          ) : !prices.data ? (
            <Skeleton className="h-24" />
          ) : (
            <PriceEntriesTable
              key={variantIds.join(",")}
              priceListId={priceListId}
              currency={list.currency}
              variantIds={variantIds}
              rows={prices.data}
              canWrite={canWrite}
            />
          )}
        </>
      )}
    </Container>
  )
}
