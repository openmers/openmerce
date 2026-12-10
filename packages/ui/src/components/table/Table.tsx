import type { ComponentProps } from "react"
import { cn } from "../../utils/cn"

export function Table({ className, ...rest }: ComponentProps<"table">) {
  return (
    <table className={cn("txt-compact-small w-full text-muted-foreground", className)} {...rest} />
  )
}

export function TableRow({ className, ...rest }: ComponentProps<"tr">) {
  return (
    <tr
      className={cn(
        "border-b border-border-secondary bg-card transition-fg hover:bg-accent",
        "[&_td:last-child]:pr-6 [&_th:last-child]:pr-6",
        "[&_td:first-child]:pl-6 [&_th:first-child]:pl-6",
        className,
      )}
      {...rest}
    />
  )
}

export function TableCell({ className, ...rest }: ComponentProps<"td">) {
  return <td className={cn("h-12 py-0 pl-0 pr-6", className)} {...rest} />
}

export function TableHeader({ className, ...rest }: ComponentProps<"thead">) {
  return (
    <thead
      className={cn(
        "border-y border-border-secondary [&_tr]:bg-accent [&_tr]:hover:bg-accent",
        className,
      )}
      {...rest}
    />
  )
}

export function TableHeaderCell({ className, ...rest }: ComponentProps<"th">) {
  return (
    <th
      className={cn(
        "h-10 py-0 pl-0 pr-6 text-left text-xs font-semibold text-muted-foreground",
        className,
      )}
      {...rest}
    />
  )
}

export function TableBody({ className, ...rest }: ComponentProps<"tbody">) {
  return <tbody className={cn("border-b border-border-secondary", className)} {...rest} />
}
