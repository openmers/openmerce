import {
  Alert,
  Button,
  Container,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@openmers/ui"
import type { RedirectFormValues, RedirectStatus } from "./redirectsForm"

/** Add-redirect fields; the caller validates and submits. */
export function RedirectCreateForm({
  values,
  error,
  canSave,
  pending,
  onChange,
  onSubmit,
}: {
  values: RedirectFormValues
  error: string | null
  canSave: boolean
  pending: boolean
  onChange: (values: RedirectFormValues) => void
  onSubmit: () => void
}) {
  return (
    <Container>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
        noValidate
      >
        {error ? <Alert variant="error">{error}</Alert> : null}
        <div className="grid gap-3 md:grid-cols-4 md:items-end">
          <div className="flex flex-col gap-1">
            <Label htmlFor="fromPath">From</Label>
            <Input
              id="fromPath"
              placeholder="/old-path"
              value={values.fromPath}
              disabled={!canSave}
              onChange={(event) => onChange({ ...values, fromPath: event.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="toPath">To</Label>
            <Input
              id="toPath"
              placeholder="/new-path"
              value={values.toPath}
              disabled={!canSave}
              onChange={(event) => onChange({ ...values, toPath: event.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="status">Status</Label>
            <Select
              value={String(values.status)}
              disabled={!canSave}
              onValueChange={(value) =>
                onChange({ ...values, status: Number(value) as RedirectStatus })
              }
            >
              <SelectTrigger id="status" aria-label="Status" className="w-24">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="301">301</SelectItem>
                <SelectItem value="302">302</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {canSave ? (
            <Button type="submit" isLoading={pending}>
              Add
            </Button>
          ) : null}
        </div>
      </form>
    </Container>
  )
}
