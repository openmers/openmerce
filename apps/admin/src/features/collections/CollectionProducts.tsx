import { Alert, Badge, Button, Heading, Hint, Input, Label, Text, toast } from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import type { CollectionDetail } from "./collectionsForm"

const PRODUCT_LIMIT = 100

/** Manual membership: search the loaded product page, then add or remove one product at a time. */
export function CollectionProducts({
  collection,
  canWrite,
  onSaved,
}: {
  collection: CollectionDetail
  canWrite: boolean
  onSaved: (productPublicIds: string[]) => void
}) {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState("")
  const products = useQuery(
    orpc.admin.products.list.queryOptions({ input: { limit: PRODUCT_LIMIT } }),
  )
  const members = useMemo(() => new Set(collection.productPublicIds), [collection.productPublicIds])
  const byId = useMemo(
    () => new Map((products.data?.items ?? []).map((item) => [item.publicId, item])),
    [products.data],
  )

  const mutation = useMutation({
    mutationFn: async (input: { action: "add" | "remove"; productPublicId: string }) => {
      const payload = { publicId: collection.publicId, productPublicIds: [input.productPublicId] }
      const result =
        input.action === "add"
          ? await api.admin.collections.addProducts(payload)
          : await api.admin.collections.removeProducts(payload)
      return { result, action: input.action }
    },
    onSuccess: ({ result, action }) => {
      toast.success(action === "add" ? "Product added" : "Product removed")
      const added = new Set([...members, ...result.productPublicIds])
      if (action === "remove") {
        for (const id of result.productPublicIds) added.delete(id)
      }
      onSaved([...added])
      void queryClient.invalidateQueries({
        queryKey: orpc.admin.collections.get.key({ input: { publicId: collection.publicId } }),
      })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  const term = search.trim().toLowerCase()
  const results = (products.data?.items ?? []).filter(
    (item) =>
      term === "" ||
      item.name.toLowerCase().includes(term) ||
      item.slug.toLowerCase().includes(term),
  )

  return (
    <div className="flex flex-col gap-3">
      <Heading level="h2">Products</Heading>
      <Text size="small" className="text-muted-foreground">
        Membership applies to every variant of a product. Products must be visible on this channel.
      </Text>
      {products.error ? <Alert variant="error">{toApiError(products.error).message}</Alert> : null}

      <div className="flex flex-col gap-2">
        <Label htmlFor="collection-product-search">Search products</Label>
        <Input
          id="collection-product-search"
          value={search}
          placeholder="Name or slug"
          onChange={(event) => setSearch(event.target.value)}
        />
        <Hint>Results come from the most recently updated products.</Hint>
        <div className="flex flex-col gap-2">
          {results.map((product) => {
            const isMember = members.has(product.publicId)
            return (
              <div
                key={product.publicId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2"
              >
                <div className="flex flex-col">
                  <Text size="small">{product.name || product.slug}</Text>
                  <Text size="small" className="text-muted-foreground">
                    {product.slug}
                  </Text>
                </div>
                <div className="flex items-center gap-2">
                  {isMember ? <Badge size="2xsmall">Member</Badge> : null}
                  {canWrite ? (
                    <Button
                      type="button"
                      size="small"
                      variant={isMember ? "danger" : "secondary"}
                      isLoading={mutation.isPending}
                      onClick={() =>
                        mutation.mutate({
                          action: isMember ? "remove" : "add",
                          productPublicId: product.publicId,
                        })
                      }
                    >
                      {isMember ? "Remove" : "Add"}
                    </Button>
                  ) : null}
                </div>
              </div>
            )
          })}
          {results.length === 0 && !products.isPending ? (
            <Text size="small" className="text-muted-foreground">
              No products match the search.
            </Text>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label>Current members</Label>
        {collection.productPublicIds.length === 0 ? (
          <Text size="small" className="text-muted-foreground">
            No products in this collection.
          </Text>
        ) : (
          <div className="flex flex-wrap gap-2">
            {collection.productPublicIds.map((publicId) => {
              const known = byId.get(publicId)
              return (
                <Badge key={publicId} size="2xsmall">
                  {known?.name || publicId}
                </Badge>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
