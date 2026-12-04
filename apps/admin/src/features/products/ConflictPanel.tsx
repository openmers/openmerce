import {
  Alert,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
} from "@openmers/ui"
import { productFields } from "./ProductForm"
import { diffFields, type ProductFormValues } from "./productForm"

/** Version conflict: the server's current values next to the user's, then reload or overwrite. */
export function ConflictPanel({
  mine,
  server,
  pending,
  onReload,
  onOverwrite,
}: {
  mine: ProductFormValues
  server: ProductFormValues
  pending: boolean
  onReload: () => void
  onOverwrite: () => void
}) {
  const changed = new Set(diffFields(mine, server))
  return (
    <div className="flex flex-col gap-3">
      <Alert variant="warning">
        Someone else saved this product while you were editing. Compare the values below.
      </Alert>
      <Table aria-label="Conflicting fields">
        <TableHeader>
          <TableRow>
            <TableHeaderCell>Field</TableHeaderCell>
            <TableHeaderCell>Your value</TableHeaderCell>
            <TableHeaderCell>Current value</TableHeaderCell>
          </TableRow>
        </TableHeader>
        <TableBody>
          {productFields
            .filter((field) => changed.has(field.name))
            .map((field) => (
              <TableRow key={field.name}>
                <TableCell>{field.label}</TableCell>
                <TableCell>{mine[field.name] || "-"}</TableCell>
                <TableCell>{server[field.name] || "-"}</TableCell>
              </TableRow>
            ))}
        </TableBody>
      </Table>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onReload}>
          Reload
        </Button>
        <Button type="button" variant="danger" isLoading={pending} onClick={onOverwrite}>
          Overwrite
        </Button>
      </div>
    </div>
  )
}
