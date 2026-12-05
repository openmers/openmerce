/**
 * Event name ↔ payload mapping (`04-olaylar-isler-outbox` §3). Events are born as outbox rows: the
 * row carries the dotted name and a small payload (ids + changed field names), never the entity.
 * The mapping is compile-time only; there is no runtime registry to keep in sync.
 */
export type EventDefinition<Name extends string = string, Payload = unknown> = {
  /** Dotted event name, e.g. `order.placed`. */
  readonly name: Name
  /** Type-only phantom field: carries `Payload` without a runtime value. */
  readonly __payload?: Payload
}

export type EventName<Def extends EventDefinition> = Def["name"]

export type EventPayload<Def extends EventDefinition> =
  Def extends EventDefinition<string, infer Payload> ? Payload : never

/** Name → payload map for a feature's event tuple: `EventMap<typeof catalogEvents>`. */
export type EventMap<Defs extends readonly EventDefinition[]> = {
  [Def in Defs[number] as Def["name"]]: EventPayload<Def>
}
