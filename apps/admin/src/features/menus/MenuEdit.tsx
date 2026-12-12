import {
  Alert,
  Button,
  Container,
  Heading,
  Hint,
  Input,
  Label,
  Skeleton,
  toast,
} from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { apiErrorCode, toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { DuplicateMenuButton } from "./DuplicateMenuButton"
import { MenuItemsEditor } from "./MenuItemsEditor"
import {
  type DraftItem,
  fromNodes,
  hasErrors,
  type MenuErrors,
  newDraftItem,
  toMenuInput,
  validateDraft,
} from "./menuTree"
import type { MenuDetail } from "./menuTypes"

export function MenuEdit({ handle }: { handle: string }) {
  const query = useQuery(rpc.admin.menus.get.queryOptions({ input: { handle } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />
  return <MenuEditor key={query.data.publicId} menu={query.data} />
}

/** Edits the title and the whole nested item tree, replacing it in one versioned save. */
function MenuEditor({ menu }: { menu: MenuDetail }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canSave = can("pages:write")
  const [title, setTitle] = useState(menu.title)
  const [items, setItems] = useState<DraftItem[]>(() => fromNodes(menu.items))
  const [version, setVersion] = useState(menu.version)
  const [errors, setErrors] = useState<MenuErrors>({ items: {} })
  const [conflict, setConflict] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: async () => {
      const found = validateDraft(title, items)
      if (hasErrors(found)) throw Object.assign(new Error("invalid"), { found })
      return rpc.admin.menus.set(toMenuInput(menu.handle, title, version, items))
    },
    onSuccess: (result) => {
      toast.success("Menu saved")
      setVersion(result.version)
      setConflict(null)
      setErrors({ items: {} })
      void queryClient.invalidateQueries({ queryKey: rpc.admin.menus.key() })
    },
    onError: (error) => {
      const found = (error as { found?: MenuErrors }).found
      if (found) {
        setErrors(found)
        return
      }
      if (apiErrorCode(error) === "CONFLICT") {
        setConflict("This menu was changed by someone else. Reload the page and try again.")
        return
      }
      setErrors({ items: {}, form: toApiError(error).message })
    },
  })

  return (
    <div className="flex flex-col gap-4">
      <Container className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Link to="/settings/menus" className="text-sm text-fg-muted hover:underline">
            Back to menus
          </Link>
          <Heading level="h1">{menu.handle}</Heading>
        </div>
        {canSave ? <DuplicateMenuButton handle={menu.handle} /> : null}
      </Container>

      <Container>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            save.mutate()
          }}
          noValidate
        >
          {errors.form ? <Alert variant="error">{errors.form}</Alert> : null}
          {conflict ? <Alert variant="warning">{conflict}</Alert> : null}

          <fieldset className="flex flex-col gap-2" disabled={!canSave}>
            <Label htmlFor="menu-title">Title</Label>
            <Input
              id="menu-title"
              value={title}
              aria-invalid={errors.title ? true : undefined}
              onChange={(event) => setTitle(event.target.value)}
            />
            {errors.title ? <Hint variant="error">{errors.title}</Hint> : null}
          </fieldset>

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>Items</Label>
              {canSave ? (
                <Button
                  type="button"
                  size="small"
                  variant="secondary"
                  onClick={() => setItems((current) => [...current, newDraftItem()])}
                >
                  Add item
                </Button>
              ) : null}
            </div>
            <MenuItemsEditor items={items} errors={errors} canSave={canSave} onChange={setItems} />
          </div>

          {canSave ? (
            <div className="flex justify-end">
              <Button type="submit" isLoading={save.isPending}>
                Save
              </Button>
            </div>
          ) : null}
        </form>
      </Container>
    </div>
  )
}
