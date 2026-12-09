import {
  Button,
  Hint,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusBadge,
} from "@openmers/ui"
import {
  type DraftItem,
  insertChild,
  insertSibling,
  type MenuErrors,
  moveItem,
  newDraftItem,
  removeItem,
  updateItem,
} from "./menuTree"
import {
  MENU_MAX_DEPTH,
  MENU_TARGET_LABELS,
  MENU_TARGET_TYPES,
  type MenuTargetType,
} from "./menuTypes"

type Props = {
  items: DraftItem[]
  errors: MenuErrors
  canSave: boolean
  depth?: number
  onChange: (items: DraftItem[]) => void
}

/** Nested, ordered menu items with add/remove/move controls (no drag and drop). */
export function MenuItemsEditor({ items, errors, canSave, depth = 1, onChange }: Props) {
  if (items.length === 0) {
    return <Hint>No items yet. Add the first item below.</Hint>
  }

  return (
    <ul className="flex flex-col gap-3">
      {items.map((item, index) => (
        <li key={item.id} className="rounded-lg border border-border p-3">
          <div className="flex flex-col gap-2">
            <div className="grid gap-2 md:grid-cols-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor={`label-${item.id}`}>Label</Label>
                <Input
                  id={`label-${item.id}`}
                  value={item.label}
                  disabled={!canSave}
                  aria-invalid={errors.items[item.id]?.startsWith("Label") ? true : undefined}
                  onChange={(event) =>
                    onChange(updateItem(items, item.id, { label: event.target.value }))
                  }
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`type-${item.id}`}>Target type</Label>
                <Select
                  value={item.targetType}
                  disabled={!canSave}
                  onValueChange={(value) =>
                    onChange(updateItem(items, item.id, { targetType: value as MenuTargetType }))
                  }
                >
                  <SelectTrigger id={`type-${item.id}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MENU_TARGET_TYPES.map((type) => (
                      <SelectItem key={type} value={type}>
                        {MENU_TARGET_LABELS[type]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`target-${item.id}`}>Target</Label>
                <Input
                  id={`target-${item.id}`}
                  value={item.target}
                  disabled={!canSave}
                  placeholder={
                    item.targetType === "url" ? "https://example.com or /path" : "public id"
                  }
                  aria-invalid={
                    errors.items[item.id] && !errors.items[item.id]?.startsWith("Label")
                      ? true
                      : undefined
                  }
                  onChange={(event) =>
                    onChange(updateItem(items, item.id, { target: event.target.value }))
                  }
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {item.broken ? <StatusBadge color="red">Broken target</StatusBadge> : null}
              {errors.items[item.id] ? <Hint variant="error">{errors.items[item.id]}</Hint> : null}
            </div>

            {canSave ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="small"
                  variant="secondary"
                  disabled={depth >= MENU_MAX_DEPTH}
                  onClick={() => onChange(insertChild(items, item.id, newDraftItem()))}
                >
                  Add child
                </Button>
                <Button
                  type="button"
                  size="small"
                  variant="secondary"
                  onClick={() => onChange(insertSibling(items, item.id, newDraftItem()))}
                >
                  Add sibling
                </Button>
                <Button
                  type="button"
                  size="small"
                  variant="secondary"
                  disabled={index === 0}
                  onClick={() => onChange(moveItem(items, item.id, -1))}
                >
                  Move up
                </Button>
                <Button
                  type="button"
                  size="small"
                  variant="secondary"
                  disabled={index === items.length - 1}
                  onClick={() => onChange(moveItem(items, item.id, 1))}
                >
                  Move down
                </Button>
                <Button
                  type="button"
                  size="small"
                  variant="danger"
                  onClick={() => onChange(removeItem(items, item.id))}
                >
                  Remove
                </Button>
              </div>
            ) : null}
          </div>

          {item.children.length > 0 ? (
            <div className="mt-3 border-l border-border pl-3">
              <MenuItemsEditor
                items={item.children}
                errors={errors}
                canSave={canSave}
                depth={depth + 1}
                onChange={(children) => onChange(updateItem(items, item.id, { children }))}
              />
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  )
}
