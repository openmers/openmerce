import {
  Alert,
  Button,
  Container,
  Hint,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@openmers/ui"
import type { FormEvent, ReactNode } from "react"
import {
  type FieldErrors,
  type ProductField,
  type ProductFormValues,
  type ProductStatus,
  statusLabel,
} from "./productForm"

type FieldDef = {
  name: ProductField
  label: string
  multiline?: boolean
  createOnly?: boolean
  status?: boolean
}

function StatusSelect({
  value,
  onChange,
}: {
  value: ProductStatus
  onChange: (value: ProductStatus) => void
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as ProductStatus)}>
      <SelectTrigger id="status" aria-labelledby="status-label">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(statusLabel).map(([option, label]) => (
          <SelectItem key={option} value={option}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function TaxCategorySelect({
  value,
  onChange,
  categories,
}: {
  value: string
  onChange: (value: string) => void
  categories: { code: string; name: string }[]
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id="taxCategoryCode" aria-labelledby="taxCategoryCode-label">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {categories.map((category) => (
          <SelectItem key={category.code} value={category.code}>
            {category.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export const productFields: FieldDef[] = [
  { name: "lang", label: "Language", createOnly: true },
  { name: "name", label: "Title" },
  { name: "status", label: "Status", status: true },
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
  taxCategories = [],
}: {
  mode: "create" | "edit"
  values: ProductFormValues
  errors: FieldErrors
  canSave: boolean
  pending: boolean
  onChange: (values: ProductFormValues) => void
  onSubmit: () => void
  children?: ReactNode
  /** Codes from `admin.tax.categories.list`; empty until the query resolves. */
  taxCategories?: { code: string; name: string }[]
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
                  <Label id={`${field.name}-label`} htmlFor={field.name}>
                    {field.label}
                  </Label>
                  {field.status ? (
                    <StatusSelect
                      value={values.status}
                      onChange={(status) => onChange({ ...values, status })}
                    />
                  ) : field.name === "taxCategoryCode" ? (
                    <TaxCategorySelect
                      value={values.taxCategoryCode}
                      categories={taxCategories}
                      onChange={(taxCategoryCode) => onChange({ ...values, taxCategoryCode })}
                    />
                  ) : field.multiline ? (
                    <Textarea {...props} />
                  ) : (
                    <Input {...props} />
                  )}
                  {error ? (
                    <Hint id={`${field.name}-error`} variant="error">
                      {error}
                    </Hint>
                  ) : field.name === "slug" ? (
                    <Hint id="slug-hint">Generated from the title when left empty.</Hint>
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
