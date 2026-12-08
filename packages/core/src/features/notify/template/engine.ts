// A small notification template language that runs on Workers without eval/new Function.
// Supports `{{ path }}`, `{{#if path}}...{{else}}...{{/if}}`, `{{#each path}}...{{/each}}` and
// nested blocks. Values are HTML-escaped in html mode and raw in text mode. There is no unescaped
// syntax. Paths only read own properties, so prototype keys never resolve.
// 15-bildirimler §3 (limited template language, no arbitrary code).

export type TemplateMode = "html" | "text"

export type TemplateErrorCode =
  | "malformed_tag"
  | "unclosed_block"
  | "unexpected_tag"
  | "unknown_block"
  | "invalid_path"

export class TemplateError extends Error {
  readonly code: TemplateErrorCode

  constructor(code: TemplateErrorCode, message: string) {
    super(message)
    this.name = "TemplateError"
    this.code = code
  }
}

const OPEN = "{{"
const CLOSE = "}}"
const FORBIDDEN = new Set(["__proto__", "constructor", "prototype"])
const PATH = /^[A-Za-z_$][A-Za-z0-9_$]*(\.[A-Za-z_$][A-Za-z0-9_$]*)*$/

type Token =
  | { kind: "text"; value: string }
  | { kind: "var"; path: string[] }
  | { kind: "if"; path: string[] }
  | { kind: "each"; path: string[] }
  | { kind: "else" }
  | { kind: "endIf" }
  | { kind: "endEach" }

type Node =
  | { type: "text"; value: string }
  | { type: "var"; path: string[] }
  | { type: "if"; path: string[]; consequent: Node[]; otherwise: Node[] }
  | { type: "each"; path: string[]; body: Node[] }

function parsePath(expression: string): string[] {
  const trimmed = expression.trim()
  if (!PATH.test(trimmed)) {
    throw new TemplateError("invalid_path", `Invalid path: "${trimmed}"`)
  }
  const parts = trimmed.split(".")
  for (const part of parts) {
    if (FORBIDDEN.has(part)) {
      throw new TemplateError("invalid_path", `Forbidden path segment: "${part}"`)
    }
  }
  return parts
}

function tokenFrom(raw: string): Token {
  if (raw === "else") return { kind: "else" }
  if (raw.startsWith("#")) {
    const match = /^#(if|each)\s+(.+)$/.exec(raw)
    if (!match) throw new TemplateError("unknown_block", `Unknown block: "${raw}"`)
    return { kind: match[1] as "if" | "each", path: parsePath(match[2] as string) }
  }
  if (raw.startsWith("/")) {
    if (raw === "/if") return { kind: "endIf" }
    if (raw === "/each") return { kind: "endEach" }
    throw new TemplateError("unknown_block", `Unknown closing tag: "${raw}"`)
  }
  return { kind: "var", path: parsePath(raw) }
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let cursor = 0
  while (cursor < source.length) {
    const start = source.indexOf(OPEN, cursor)
    if (start === -1) {
      tokens.push({ kind: "text", value: source.slice(cursor) })
      break
    }
    if (start > cursor) tokens.push({ kind: "text", value: source.slice(cursor, start) })
    const end = source.indexOf(CLOSE, start + OPEN.length)
    if (end === -1) {
      throw new TemplateError("malformed_tag", `Unclosed tag at position ${start}`)
    }
    tokens.push(tokenFrom(source.slice(start + OPEN.length, end).trim()))
    cursor = end + CLOSE.length
  }
  return tokens
}

function parse(tokens: Token[]): Node[] {
  let position = 0

  const parseNodes = (stops: ReadonlySet<Token["kind"]>): { nodes: Node[]; stop?: Token } => {
    const nodes: Node[] = []
    while (position < tokens.length) {
      const token = tokens[position] as Token
      if (stops.has(token.kind)) {
        position += 1
        return { nodes, stop: token }
      }
      position += 1
      if (token.kind === "text") {
        nodes.push({ type: "text", value: token.value })
      } else if (token.kind === "var") {
        nodes.push({ type: "var", path: token.path })
      } else if (token.kind === "if") {
        const branch = parseNodes(new Set<Token["kind"]>(["else", "endIf"]))
        let otherwise: Node[] = []
        if (branch.stop?.kind === "else") {
          const rest = parseNodes(new Set<Token["kind"]>(["endIf"]))
          if (!rest.stop) throw new TemplateError("unclosed_block", "Unclosed {{#if}} block")
          otherwise = rest.nodes
        } else if (!branch.stop) {
          throw new TemplateError("unclosed_block", "Unclosed {{#if}} block")
        }
        nodes.push({ type: "if", path: token.path, consequent: branch.nodes, otherwise })
      } else if (token.kind === "each") {
        const body = parseNodes(new Set<Token["kind"]>(["endEach"]))
        if (!body.stop) throw new TemplateError("unclosed_block", "Unclosed {{#each}} block")
        nodes.push({ type: "each", path: token.path, body: body.nodes })
      } else {
        throw new TemplateError("unexpected_tag", `Unexpected {{${token.kind}}}`)
      }
    }
    return { nodes }
  }

  return parseNodes(new Set()).nodes
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function resolvePath(path: string[], scopes: readonly unknown[]): unknown {
  const [head, ...rest] = path
  if (head === undefined) return undefined
  let value: unknown
  let found = false
  for (const scope of scopes) {
    if (isRecord(scope) && Object.hasOwn(scope, head)) {
      value = scope[head]
      found = true
      break
    }
  }
  if (!found) return undefined
  for (const part of rest) {
    if (!isRecord(value) || !Object.hasOwn(value, part)) return undefined
    value = value[part]
  }
  return value
}

function isTruthy(value: unknown): boolean {
  if (value === undefined || value === null || value === false) return false
  if (typeof value === "number") return !Number.isNaN(value) && value !== 0
  if (typeof value === "string") return value.length > 0
  if (Array.isArray(value)) return value.length > 0
  return true
}

function stringify(value: unknown): string {
  if (value === undefined || value === null) return ""
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value)
  }
  return ""
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character)
}

function renderNodes(
  nodes: Node[],
  scopes: readonly unknown[],
  mode: TemplateMode,
  output: string[],
): void {
  for (const node of nodes) {
    if (node.type === "text") {
      output.push(node.value)
    } else if (node.type === "var") {
      const text = stringify(resolvePath(node.path, scopes))
      output.push(mode === "html" ? escapeHtml(text) : text)
    } else if (node.type === "if") {
      const value = resolvePath(node.path, scopes)
      renderNodes(isTruthy(value) ? node.consequent : node.otherwise, scopes, mode, output)
    } else {
      const value = resolvePath(node.path, scopes)
      if (!Array.isArray(value)) continue
      for (const item of value) renderNodes(node.body, [item, ...scopes], mode, output)
    }
  }
}

export function renderTemplate(source: string, data: unknown, mode: TemplateMode = "html"): string {
  const output: string[] = []
  renderNodes(parse(tokenize(source)), [data], mode, output)
  return output.join("")
}
