import { Button, Container, Label, Textarea } from "@openmers/ui"

/** Bulk paste: one `from to` pair per line, imported with per-row results in a toast. */
export function RedirectImportForm({
  text,
  canImport,
  pending,
  onChange,
  onSubmit,
}: {
  text: string
  canImport: boolean
  pending: boolean
  onChange: (text: string) => void
  onSubmit: () => void
}) {
  return (
    <Container className="flex flex-col gap-2">
      <Label htmlFor="redirect-import">Import</Label>
      <Textarea
        id="redirect-import"
        rows={5}
        placeholder={"/old /new\n/another /target"}
        value={text}
        disabled={!canImport}
        onChange={(event) => onChange(event.target.value)}
      />
      {canImport ? (
        <div className="flex justify-end">
          <Button type="button" variant="secondary" isLoading={pending} onClick={onSubmit}>
            Import
          </Button>
        </div>
      ) : null}
    </Container>
  )
}
