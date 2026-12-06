import type { Db } from "@openmers/core"
import * as schema from "@openmers/db"
import { drizzle } from "drizzle-orm/d1"
import type { D1Binding, D1Session } from "./bindings"

/** Read-replication preference: the replica nearest the caller unless a primary read is required. */
const READ_CONSTRAINT = "first-unconstrained" as const

export type D1Handles = {
  /** Writes and consistent reads go to the primary database. */
  db: Db
  /** Storefront reads: a D1 read session, or `db` when the binding has no Sessions API. */
  readDb: Db
  /** Bookmark passed into this request by the caller (see `collectBookmark`). */
  bookmark?: string
  /** Bookmark observed by the read session; `undefined` without the Sessions API. */
  collectBookmark(): string | undefined
}

// `withSession` accepts either a constraint or a bookmark, so a bookmark from the previous request
// resumes read-your-writes ordering. The bookmark comes from a client header/cookie: only the D1
// shape (hex groups joined by dashes) is passed on, anything else falls back to the constraint.
const BOOKMARK_SHAPE = /^[0-9a-f]{8}(?:-[0-9a-f]+){2,}$/i

function drizzleFor(client: D1Binding | D1Session): Db {
  // Drizzle's D1 driver is typed against the Workers globals; the structural binding is equivalent.
  return drizzle(client as never, { schema }) as unknown as Db
}

/**
 * Builds the two Drizzle handles for Cloudflare (`01-platform-arayuzu` §2). `db` is the primary;
 * `readDb` is a read session so storefront reads can be served by a replica while staying consistent
 * within one request. The session is created once here, i.e. once per request-scoped platform.
 */
export function createD1(binding: D1Binding, opts: { bookmark?: string } = {}): D1Handles {
  const resume = opts.bookmark && BOOKMARK_SHAPE.test(opts.bookmark) ? opts.bookmark : undefined
  const session = binding.withSession?.(resume ?? READ_CONSTRAINT)
  const db = drizzleFor(binding)
  return {
    db,
    readDb: session ? drizzleFor(session) : db,
    bookmark: opts.bookmark,
    collectBookmark: () => session?.getBookmark?.() ?? undefined,
  }
}
