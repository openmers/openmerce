import {
  Alert,
  Button,
  Heading,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
  toast,
} from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import type { PageListItem } from "./pagesForm"

const ROLES = [
  { role: "terms", label: "Terms" },
  { role: "privacy", label: "Privacy" },
  { role: "returns", label: "Returns" },
  { role: "shipping", label: "Shipping" },
  { role: "distance-sales", label: "Distance sales" },
] as const

type LegalRole = (typeof ROLES)[number]["role"]
type Values = Record<LegalRole, string>

const NONE = "none"

function toValues(mapping: Record<string, string | null>): Values {
  return Object.fromEntries(ROLES.map(({ role }) => [role, mapping[role] ?? NONE])) as Values
}

/** Channel role → page assignment for the storefront footer and checkout links. */
export function LegalPagesCard({ pages }: { pages: PageListItem[] }) {
  const query = useQuery(rpc.admin.pages.legalRoles.get.queryOptions())

  if (query.error) {
    return (
      <div className="rounded-lg bg-card p-6 shadow-elevation-card-rest">
        <Heading level="h2">Legal pages</Heading>
        <Alert variant="error" className="mt-4">
          {toApiError(query.error).message}
        </Alert>
      </div>
    )
  }
  if (!query.data) {
    return (
      <div className="rounded-lg bg-card p-6 shadow-elevation-card-rest">
        <Heading level="h2">Legal pages</Heading>
        <Text size="small" className="mt-2 text-muted-foreground">
          Loading…
        </Text>
      </div>
    )
  }
  return (
    <div className="rounded-lg bg-card p-6 shadow-elevation-card-rest">
      <Heading level="h2">Legal pages</Heading>
      <Text size="small" className="mt-2 text-muted-foreground">
        The storefront footer and checkout link to the page chosen for each role.
      </Text>
      <LegalPagesForm
        key={JSON.stringify(query.data)}
        mapping={query.data}
        pages={pages.filter((page) => page.status === "published")}
      />
    </div>
  )
}

function LegalPagesForm({
  mapping,
  pages,
}: {
  mapping: Record<string, string | null>
  pages: PageListItem[]
}) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canSave = can("pages:write")
  const [values, setValues] = useState<Values>(() => toValues(mapping))

  const save = useMutation({
    mutationFn: () =>
      rpc.admin.pages.legalRoles.set({
        terms: values.terms === NONE ? null : values.terms,
        privacy: values.privacy === NONE ? null : values.privacy,
        returns: values.returns === NONE ? null : values.returns,
        shipping: values.shipping === NONE ? null : values.shipping,
        "distance-sales": values["distance-sales"] === NONE ? null : values["distance-sales"],
      }),
    onSuccess: () => {
      toast.success("Legal pages saved")
      void queryClient.invalidateQueries({ queryKey: rpc.admin.pages.legalRoles.get.key() })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  return (
    <form
      className="mt-4 flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      {pages.length === 0 ? (
        <Text size="small" className="text-muted-foreground">
          Publish a page first.
        </Text>
      ) : (
        <fieldset className="grid gap-3 sm:grid-cols-2" disabled={!canSave}>
          {ROLES.map(({ role, label }) => (
            <div key={role} className="flex flex-col gap-1">
              <Label htmlFor={`legal-role-${role}`}>{label}</Label>
              <Select
                value={values[role]}
                onValueChange={(value) => setValues((current) => ({ ...current, [role]: value }))}
              >
                <SelectTrigger id={`legal-role-${role}`} aria-label={label}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Not assigned</SelectItem>
                  {pages.map((page) => (
                    <SelectItem key={page.publicId} value={page.publicId}>
                      {page.title || page.slug || page.publicId}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </fieldset>
      )}
      {canSave && pages.length > 0 ? (
        <div className="flex justify-end">
          <Button type="submit" isLoading={save.isPending}>
            Save
          </Button>
        </div>
      ) : null}
    </form>
  )
}
