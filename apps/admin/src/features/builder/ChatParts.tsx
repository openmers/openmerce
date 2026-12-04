import { Badge, Button, cn, Text } from "@openmers/ui"
import type { ReactNode } from "react"

// Building blocks of the chat transcript; the agent loop will feed them once it exists.

export function ChatMessage({ role, children }: { role: "user" | "agent"; children: ReactNode }) {
  return (
    <div
      className={cn(
        "txt-small max-w-[85%] rounded-lg px-3 py-2",
        role === "user" ? "self-end bg-secondary" : "self-start bg-card",
      )}
    >
      {children}
    </div>
  )
}

function Collapsible({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  return (
    <details className="group rounded-lg border bg-card">
      <summary className="txt-compact-small-plus flex cursor-pointer items-center gap-2 px-3 py-2 text-muted-foreground">
        {summary}
      </summary>
      <div className="txt-small border-t px-3 py-2">{children}</div>
    </details>
  )
}

/** The model's reasoning summary, collapsed by default. */
export function ReasoningCard({ children }: { children: ReactNode }) {
  return <Collapsible summary="Reasoning">{children}</Collapsible>
}

type ToolStatus = "running" | "done" | "failed"
const statusColor = { running: "blue", done: "green", failed: "red" } as const

/** One tool call: name, short input, result. */
export function ToolCallCard({
  name,
  status,
  input,
  children,
}: {
  name: string
  status: ToolStatus
  input?: string
  children?: ReactNode
}) {
  return (
    <Collapsible
      summary={
        <>
          <span className="font-mono">{name}</span>
          <Badge size="2xsmall" color={statusColor[status]}>
            {status}
          </Badge>
        </>
      }
    >
      {input && (
        <Text size="small" family="mono">
          {input}
        </Text>
      )}
      {children}
    </Collapsible>
  )
}

/** A question from the agent with one button per option. */
export function QuestionCard({
  question,
  options,
  onAnswer,
}: {
  question: string
  options: string[]
  onAnswer: (option: string) => void
}) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card p-3">
      <Text size="small" weight="plus">
        {question}
      </Text>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Button key={option} size="small" variant="secondary" onClick={() => onAnswer(option)}>
            {option}
          </Button>
        ))}
      </div>
    </div>
  )
}
