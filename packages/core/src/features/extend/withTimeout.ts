export class OperationTimeout extends Error {
  constructor(readonly ms: number) {
    super(`operation timed out after ${ms} ms`)
    this.name = "OperationTimeout"
  }
}

export type TimeoutOptions<T> = {
  ms: number
  /** Value returned on timeout or failure (shipping, tax); without it the error is thrown (payment). */
  fallback?: () => T
  /** Injectable timer so tests and runtimes without global timers control the clock. */
  setTimer?: (fn: () => void, ms: number) => () => void
}

const defaultTimer = (fn: () => void, ms: number) => {
  const id = setTimeout(fn, ms)
  return () => clearTimeout(id)
}

/** Races an async operation against a timer; the timer is always cleared. */
export async function withTimeout<T>(
  run: () => Promise<T>,
  options: TimeoutOptions<T>,
): Promise<T> {
  const timer = options.setTimer ?? defaultTimer
  let cancel = () => {}
  const timeout = new Promise<never>((_, reject) => {
    cancel = timer(() => reject(new OperationTimeout(options.ms)), options.ms)
  })
  try {
    return await Promise.race([run(), timeout])
  } catch (error) {
    if (options.fallback) return options.fallback()
    throw error
  } finally {
    cancel()
  }
}
