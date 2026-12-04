import { Alert, Button, Container, Hint, Input, Label, Textarea } from "@openmers/ui"
import type { FormEvent, ReactNode } from "react"
import type { FieldErrors, ProductField, ProductFormValues } from "./productForm"

type FieldDef = { name: ProductField; label: string; multiline?: boolean; createOnly?: boolean }

export const productFields: FieldDef[] = [
  { name: "lang", label: "Language", createOnly: true },
  { name: "name", label: "Title" },
  { name: "slug", label: "Handle" },
  { name: "description", label: "Description", multiline: true },
  { name: "seoTitle", label: "SEO title" },
  { name: "seoDescription", label: "SEO description", multiline: true },
  { name: "robots", label: "Robots" },
  { name: "sku", label: "SKU", createOnly: true },
  { name: "taxCategoryCode", label: "Tax category", createOnly: true },
]

/** Controlled product fields; validation happens in the caller with the contract schema. */
export function ProductForm({
  mode,
  values,
  errors,
  canSave,
  pending,
  onChange,
  onSubmit,
  children,
}: {
  mode: "create" | "edit"
  values: ProductFormValues
  errors: FieldErrors
  canSave: boolean
  pending: boolean
  onChange: (values: ProductFormValues) => void
  onSubmit: () => void
  children?: ReactNode
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit()
  }

  return (
    <Container>
      <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
        {errors.form ? <Alert variant="error">{errors.form}</Alert> : null}
        <fieldset className="flex flex-col gap-3" disabled={!canSave}>
          {productFields
            .filter((field) => mode === "create" || !field.createOnly)
            .map((field) => {
              const error = errors[field.name]
              const props = {
                id: field.name,
                value: values[field.name],
                "aria-invalid": error ? true : undefined,
                "aria-describedby": error ? `${field.name}-error` : undefined,
                onChange: (event: { target: { value: string } }) =>
                  onChange({ ...values, [field.name]: event.target.value }),
              }
              return (
                <div key={field.name} className="flex flex-col gap-1">
                  <Label htmlFor={field.name}>{field.label}</Label>
                  {field.multiline ? <Textarea {...props} /> : <Input {...props} />}
                  {error ? (
                    <Hint id={`${field.name}-error`} variant="error">
                      {error}
                    </Hint>
                  ) : null}
                </div>
              )
            })}
        </fieldset>
        <div className="flex items-center justify-end gap-2">
          {children}
          {canSave ? (
            <Button type="submit" isLoading={pending}>
              {mode === "create" ? "Create" : "Save"}
            </Button>
          ) : null}
        </div>
      </form>
    </Container>
  )
}
