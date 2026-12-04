import {
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useRef,
  useState,
} from "react"
import { cn } from "../../utils/cn"

type Props = Omit<ComponentProps<"div">, "children"> & {
  start: ReactNode
  end: ReactNode
  /** Start pane width in percent of the container. */
  defaultSize?: number
  minSize?: number
  maxSize?: number
  /** Accessible name of the drag handle. */
  handleLabel?: string
}

const KEY_STEP = 2

/** Two horizontal panes with a draggable, keyboard-operable separator between them. */
export function ResizableSplit({
  start,
  end,
  defaultSize = 50,
  minSize = 20,
  maxSize = 80,
  handleLabel = "Resize panels",
  className,
  ...rest
}: Props) {
  const [size, setSize] = useState(defaultSize)
  const root = useRef<HTMLDivElement>(null)
  const clamp = (value: number) => Math.min(maxSize, Math.max(minSize, value))

  function drag(event: PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    const rect = root.current?.getBoundingClientRect()
    if (!rect?.width) return
    setSize(clamp(((event.clientX - rect.left) / rect.width) * 100))
  }

  function key(event: KeyboardEvent<HTMLDivElement>) {
    const delta = { ArrowLeft: -KEY_STEP, ArrowRight: KEY_STEP }[event.key]
    if (delta === undefined) return
    event.preventDefault()
    setSize((current) => clamp(current + delta))
  }

  return (
    <div
      ref={root}
      className={cn("flex min-h-0 w-full", className)}
      style={{ "--split-start": `${size}%` } as CSSProperties}
      {...rest}
    >
      <div className="flex min-w-0 w-(--split-start) shrink-0 flex-col">{start}</div>
      {/* biome-ignore lint/a11y/useSemanticElements: a focusable, valued splitter has no native element */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={handleLabel}
        aria-valuenow={Math.round(size)}
        aria-valuemin={minSize}
        aria-valuemax={maxSize}
        tabIndex={0}
        onKeyDown={key}
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={drag}
        onPointerUp={(event) => event.currentTarget.releasePointerCapture(event.pointerId)}
        className="w-1 shrink-0 cursor-col-resize bg-border outline-none hover:bg-ring focus-visible:bg-ring"
      />
      <div className="flex min-w-0 flex-1 flex-col">{end}</div>
    </div>
  )
}
