import { GripVertical, MoveDown, MoveUp } from "lucide-react"
import { type DragEvent, useState } from "react"
import { cn } from "../../utils/cn"
import { IconButton } from "../icon-button/IconButton"
import { Popover, PopoverContent, PopoverTrigger } from "../popover/Popover"
import { Skeleton } from "../skeleton/Skeleton"
import { moveColumnKey, normalizeColumnOrder, PINNED_COLUMNS } from "./column-order"
import { useDataTableContext } from "./context"
import { getSortLabel } from "./render-content"

/**
 * Column reorder control: native HTML5 drag and drop for pointer users plus explicit
 * up/down buttons and arrow keys for keyboard users. No extra dependency; the order stays
 * controlled through `columnOrder.state` / `onColumnOrderChange`.
 */
export function DataTableColumnOrderMenu({
  className,
  tooltip = "Reorder columns",
  title = "Reorder columns",
  pinned = PINNED_COLUMNS,
}: {
  className?: string
  tooltip?: string
  title?: string
  pinned?: readonly string[]
}) {
  const instance = useDataTableContext()
  const [dragging, setDragging] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  if (!instance.enableColumnOrder) return null
  if (instance.showSkeleton) return <Skeleton className="size-7" />

  const columns = instance.getAllColumns()
  const order = normalizeColumnOrder(
    columns.map((column) => column.id),
    instance.columnOrder,
  )
  const pinnedSet = new Set(pinned)
  const movable = order.filter((key) => !pinnedSet.has(key))
  const nameOf = (key: string) => {
    const column = columns.find((entry) => entry.id === key)
    return column ? getSortLabel(column) : key
  }
  const move = (key: string, toIndex: number) =>
    instance.setColumnOrderFromArray(moveColumnKey(order, key, toIndex, pinned))
  const moveBy = (key: string, delta: number) => move(key, order.indexOf(key) + delta)

  const onDragStart = (event: DragEvent<HTMLLIElement>, key: string) => {
    setDragging(key)
    event.dataTransfer.effectAllowed = "move"
    event.dataTransfer.setData("text/plain", key)
  }
  const onDragOver = (event: DragEvent<HTMLLIElement>, key: string) => {
    if (!dragging || dragging === key) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "move"
    setDropTarget(key)
  }
  const onDrop = (event: DragEvent<HTMLLIElement>, key: string) => {
    event.preventDefault()
    const from = dragging ?? event.dataTransfer.getData("text/plain")
    setDragging(null)
    setDropTarget(null)
    if (from) move(from, order.indexOf(key))
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <IconButton size="small" className={className} title={tooltip} aria-label={tooltip}>
          <GripVertical aria-hidden="true" />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[240px]">
        <div className="px-1 pb-1 text-xs text-muted-foreground">{title}</div>
        <ul aria-label={title} className="flex flex-col">
          {movable.map((key, index) => (
            <li
              key={key}
              data-column-key={key}
              draggable
              onDragStart={(event) => onDragStart(event, key)}
              onDragOver={(event) => onDragOver(event, key)}
              onDragLeave={() => setDropTarget((current) => (current === key ? null : current))}
              onDrop={(event) => onDrop(event, key)}
              onDragEnd={() => {
                setDragging(null)
                setDropTarget(null)
              }}
              onKeyDown={(event) => {
                if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
                event.preventDefault()
                moveBy(key, event.key === "ArrowUp" ? -1 : 1)
              }}
              className={cn("flex items-center gap-1 rounded-md px-1 py-1 text-sm select-none", {
                "bg-accent": dropTarget === key,
                "opacity-60": dragging === key,
              })}
            >
              <GripVertical className="text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{nameOf(key)}</span>
              <IconButton
                size="small"
                type="button"
                disabled={index === 0}
                title={`Move ${nameOf(key)} up`}
                aria-label={`Move ${nameOf(key)} up`}
                onClick={() => moveBy(key, -1)}
              >
                <MoveUp aria-hidden="true" />
              </IconButton>
              <IconButton
                size="small"
                type="button"
                disabled={index === movable.length - 1}
                title={`Move ${nameOf(key)} down`}
                aria-label={`Move ${nameOf(key)} down`}
                onClick={() => moveBy(key, 1)}
              >
                <MoveDown aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
