export type MetricSample = {
  name: string
  value: number
  labels?: Readonly<Record<string, string>>
}

const escapeLabel = (value: string) =>
  value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/"/g, '\\"')

/** Prometheus text exposition of a metric snapshot; metric and label names must be valid identifiers. */
export function prometheusFormat(samples: readonly MetricSample[]): string {
  const lines = samples.map(({ name, value, labels }) => {
    if (!/^[a-zA-Z_:][a-zA-Z0-9_:]*$/.test(name)) throw new Error(`Invalid metric name "${name}".`)
    const pairs = Object.entries(labels ?? {}).map(([key, label]) => {
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key)) throw new Error(`Invalid label name "${key}".`)
      return `${key}="${escapeLabel(label)}"`
    })
    return `${name}${pairs.length > 0 ? `{${pairs.join(",")}}` : ""} ${value}`
  })
  return `${lines.join("\n")}\n`
}
