import { cva } from "class-variance-authority"

// Adapted for the OpenMers design system. An empty-value check stands in for a `segment.isPlaceholder` flag.
export const dateSegmentVariants = cva([
  "outline-hidden transition-fg",
  "focus-visible:bg-bg-interactive focus-visible:text-fg-on-color",
])

export const dateSegmentPlaceholderVariants = cva("uppercase text-muted-foreground")

export const dateSegmentLiteralVariants = cva("mx-1")
