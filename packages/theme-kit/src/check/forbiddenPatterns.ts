/** Source patterns a theme must not contain: network, process access, dynamic code. */
export const FORBIDDEN_PATTERNS: readonly { name: string; pattern: RegExp }[] = [
  { name: "fetch", pattern: /\bfetch\s*\(/ },
  { name: "process", pattern: /\bprocess\s*\./ },
  { name: "env", pattern: /\b(?:import\.meta\.env|process\.env|Deno\.env)\b/ },
  { name: "eval", pattern: /\b(?:eval|new\s+Function)\s*\(/ },
  { name: "dynamic import", pattern: /\bimport\s*\(\s*[^"'`\s)]/ },
]
