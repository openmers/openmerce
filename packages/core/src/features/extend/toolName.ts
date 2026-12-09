const NAME = /^[a-z][a-z0-9_]{0,39}$/

/** Agent tool name for an app tool: `app_<appId>_<tool>`; throws on an invalid segment. */
export function appToolName(appId: string, tool: string): string {
  if (!NAME.test(appId) || !NAME.test(tool)) {
    throw new Error(`Invalid app tool name "${appId}"/"${tool}".`)
  }
  return `app_${appId}_${tool}`
}

/** Names that appear more than once, so the caller can reject the manifest. */
export function duplicateToolNames(names: readonly string[]): string[] {
  const seen = new Set<string>()
  const dupes = new Set<string>()
  for (const name of names) (seen.has(name) ? dupes : seen).add(name)
  return [...dupes].sort()
}
