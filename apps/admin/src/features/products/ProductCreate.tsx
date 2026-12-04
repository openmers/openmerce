import { Container, Heading, toast } from "@openmers/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { ProductForm } from "./ProductForm"
import {
  type CreateInput,
  emptyProduct,
  type FieldErrors,
  toCreateInput,
  validate,
} from "./productForm"

/** New product: one translation and one variant (price and stock are set elsewhere). */
export function ProductCreate() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [values, setValues] = useState(emptyProduct)
  const [errors, setErrors] = useState<FieldErrors>({})
  const categories = useQuery(orpc.admin.tax.categories.list.queryOptions({ input: {} }))

  const create = useMutation({
    mutationFn: (input: CreateInput) => api.admin.products.create(input),
    onSuccess: (result) => {
      toast.success("Product created")
      void navigate({ to: "/products/$productId", params: { productId: result.publicId } })
    },
    onError: (error) => setErrors({ form: toApiError(error).message }),
  })

  function submit() {
    const input = toCreateInput(values)
    const found = validate(input, "create")
    setErrors(found)
    if (Object.keys(found).length === 0) create.mutate(input)
  }

  return (
    <div className="flex flex-col gap-4">
      <Container>
        <Heading level="h1">New product</Heading>
      </Container>
      <ProductForm
        mode="create"
        values={values}
        errors={errors}
        canSave={can("products:write")}
        pending={create.isPending}
        onChange={setValues}
        onSubmit={submit}
        taxCategories={categories.data?.items ?? []}
      />
    </div>
  )
}
