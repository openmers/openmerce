import { FORBIDDEN_PATTERNS } from "./forbiddenPatterns"

export type ThemeFile = { path: string; content: string }
export type ThemeProblem = { path: string; line: number; rule: string }

const SOURCE = /\.(?:[cm]?[jt]sx?|astro|svelte)$/

/** Static scan of a theme's source files; returns every forbidden pattern hit with its line. */
export function checkTheme(files: readonly ThemeFile[]): ThemeProblem[] {
  const problems: ThemeProblem[] = []
  for (const file of files) {
    if (!SOURCE.test(file.path)) continue
    file.content.split("\n").forEach((text, index) => {
      for (const { name, pattern } of FORBIDDEN_PATTERNS) {
        if (pattern.test(text)) problems.push({ path: file.path, line: index + 1, rule: name })
      }
    })
  }
  return problems
}
