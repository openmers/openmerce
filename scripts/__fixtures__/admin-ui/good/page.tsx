import { Badge, Button, cn } from "@openmers/ui"
import { Check } from "@openmers/ui/icons"

// A clean admin file: @openmers/ui only, theme classes, and a data-* variant (not a value).
export function GoodPage() {
  return (
    <div className="flex min-h-96 flex-col gap-3 bg-bg-base text-foreground">
      <Badge className={cn("txt-small", "rounded-md")}>Ready</Badge>
      <Button className="data-[state=open]:bg-bg-base-pressed" variant="secondary">
        <Check aria-hidden />
        Save
      </Button>
      <a href="#feed">Feed</a>
      <a href="/docs#add">Docs</a>
    </div>
  )
}
