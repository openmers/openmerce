import { Button, buttonVariants, Input } from "@openmers/ui"
import { ArrowLeft, ExternalLink, RotateCw } from "@openmers/ui/icons"
import { type FormEvent, type ReactNode, useEffect, useState } from "react"

type Props = {
  /** Accessible name of the address field. */
  label: string
  /** Current route shown in the address field. */
  path: string
  onGo: (path: string) => void
  onReload: () => void
  onBack?: () => void
  /** Absolute or same-origin URL opened by "Open in new tab". */
  openHref: string
  children?: ReactNode
}

/** Route bar above a workspace iframe: back, reload, address field, open in new tab. */
export function FrameToolbar({ label, path, onGo, onReload, onBack, openHref, children }: Props) {
  const [draft, setDraft] = useState(path)
  useEffect(() => setDraft(path), [path])

  function submit(event: FormEvent) {
    event.preventDefault()
    const next = draft.trim()
    onGo(next.startsWith("/") ? next : `/${next}`)
  }

  return (
    <div className="flex items-center gap-2 border-b px-3 py-2">
      {onBack && (
        <Button type="button" size="small" variant="transparent" onClick={onBack}>
          <ArrowLeft aria-hidden className="size-4" />
          Back
        </Button>
      )}
      <Button type="button" size="small" variant="transparent" onClick={onReload}>
        <RotateCw aria-hidden className="size-4" />
        Reload
      </Button>
      <form onSubmit={submit} className="min-w-0 flex-1">
        <Input
          aria-label={label}
          size="small"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      </form>
      {children}
      <a
        href={openHref}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonVariants({ size: "small", variant: "transparent" })}
      >
        <ExternalLink aria-hidden className="size-4" />
        Open in new tab
      </a>
    </div>
  )
}
