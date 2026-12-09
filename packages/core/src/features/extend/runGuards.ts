export type GuardResult = { allow: true } | { allow: false; reason: string }
export type Guard<C> = (context: C) => GuardResult | Promise<GuardResult>

/** Runs guards in order; the first rejection wins and later guards are not called. */
export async function runGuards<C>(guards: readonly Guard<C>[], context: C): Promise<GuardResult> {
  for (const guard of guards) {
    const result = await guard(context)
    if (!result.allow) return result
  }
  return { allow: true }
}
