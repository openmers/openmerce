import { Alert, Container, Heading, Skeleton, toast } from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { apiErrorCode, toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import type { FacetValueRef } from "../facets/facetsForm"
import { ConflictPanel } from "./ConflictPanel"
import { FacetValuesField } from "./FacetValuesField"
import { useFacetValueOptions } from "./facetValueOptions"
import { ProductForm } from "./ProductForm"
import {
  type FieldErrors,
  type ProductDetail,
  toUpdateInput,
  toValues,
  type UpdateInput,
  validate,
} from "./productForm"
import { VariantsTable } from "./VariantsTable"

export function ProductEdit({ id }: { id: string }) {
  const query = useQuery(orpc.admin.products.get.queryOptions({ input: { publicId: id } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />
  return (
    <div className="flex flex-col gap-4">
      <EditForm product={query.data} />
      <VariantsTable variants={query.data.variants} />
    </div>
  )
}

/** Edits against `base` (its `version` is sent); a 409 loads the server copy for comparison. */
function EditForm({ product }: { product: ProductDetail }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canSave = can("products:write")
  const options = useFacetValueOptions()
  const [base, setBase] = useState(product)
  const [values, setValues] = useState(() => toValues(product))
  const [facetValues, setFacetValues] = useState<FacetValueRef[]>(() => [...product.facetValues])
  const [errors, setErrors] = useState<FieldErrors>({})
  const [conflict, setConflict] = useState<ProductDetail | null>(null)

  const save = useMutation({
    mutationFn: (input: UpdateInput) => api.admin.products.update(input),
    onSuccess: async () => {
      // Reload so the form shows the stored slug (server may normalize or generate it).
      const fresh = await api.admin.products.get({ publicId: product.publicId })
      setBase(fresh)
      setValues(toValues(fresh))
      setFacetValues([...fresh.facetValues])
      setConflict(null)
      toast.success("Product saved")
      void queryClient.invalidateQueries({
        queryKey: orpc.admin.products.get.key({ input: { publicId: product.publicId } }),
      })
    },
    onError: async (error) => {
      if (apiErrorCode(error) !== "CONFLICT") {
        setErrors({ form: toApiError(error).message })
        return
      }
      setConflict(await api.admin.products.get({ publicId: product.publicId }))
    },
  })

  function submit(against: ProductDetail) {
    const input = toUpdateInput(against, values, facetValues)
    const found = validate(input, "edit")
    setErrors(found)
    if (Object.keys(found).length === 0) save.mutate(input)
  }

  return (
    <div className="flex flex-col gap-4">
      <Container>
        <Heading level="h1">{product.translations[0]?.name ?? product.publicId}</Heading>
      </Container>
      {conflict ? (
        <Container>
          <ConflictPanel
            mine={values}
            server={toValues(conflict)}
            pending={save.isPending}
            onReload={() => {
              setBase(conflict)
              setValues(toValues(conflict))
              setFacetValues([...conflict.facetValues])
              setConflict(null)
            }}
            onOverwrite={() => {
              setBase(conflict)
              submit(conflict)
            }}
          />
        </Container>
      ) : null}
      <ProductForm
        mode="edit"
        values={values}
        errors={errors}
        canSave={canSave}
        pending={save.isPending}
        onChange={setValues}
        onSubmit={() => submit(base)}
      />
      <Container>
        <FacetValuesField
          groups={options.groups}
          value={facetValues}
          disabled={!canSave}
          onChange={setFacetValues}
        />
      </Container>
    </div>
  )
}
