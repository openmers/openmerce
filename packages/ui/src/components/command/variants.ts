import { cva } from "class-variance-authority"

// Adapted for the OpenMers design system. `[&>code]:code-body` is absent from theme.css; it was dropped.
export const commandVariants = cva([
  "flex items-center rounded-lg bg-contrast-bg-base px-4 py-1.5 shadow-elevation-code-block",
  "[&>code]:mx-2 [&>code]:text-primary-foreground",
])
