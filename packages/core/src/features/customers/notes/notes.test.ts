import { openTestDb } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { describe, expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { createDefaultChannel } from "../../channels"
import { addCustomerNote, deleteCustomerNote, editCustomerNote, pinCustomerNote } from "./mutations"
import { listCustomerNotes } from "./read"
import { CUSTOMER_NOTE_EDIT_WINDOW_MS } from "./types"

const NOW = 1_700_000_000_000
type Platform = ReturnType<typeof sqlitePlatform>

async function setup() {
  const conn = openTestDb()
  const p = sqlitePlatform(conn)
  await createDefaultChannel(p, { publicId: "chn_main", code: "main", domain: "shop.test" }, NOW)
  const channelId = conn
    .prepare("SELECT id FROM channels WHERE code = 'main'")
    .pluck()
    .get() as number
  const adminId = insertAdmin(conn)
  return { conn, p, channelId, adminId, customer: insertCustomer(conn, channelId) }
}

function insertAdmin(conn: Database.Database): number {
  return Number(
    conn
      .prepare(
        `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
         VALUES ('adm_note1', 'Ada', 'ada-note@example.com', 'active', ?, ?)`,
      )
      .run(NOW, NOW).lastInsertRowid,
  )
}

function insertCustomer(
  conn: Database.Database,
  channelId: number,
  state = "active",
  linked = true,
) {
  const publicId = `cus_${state}${linked ? "" : "x"}`
  const id = Number(
    conn
      .prepare(
        `INSERT INTO customers (public_id, email, email_normalized, source, state, created_at, updated_at)
         VALUES (?, ?, ?, 'checkout', ?, ?, ?)`,
      )
      .run(publicId, `${publicId}@example.com`, `${publicId}@example.com`, state, NOW, NOW)
      .lastInsertRowid,
  )
  if (linked) {
    conn
      .prepare(
        "INSERT INTO customer_channels (customer_id, channel_id, created_at) VALUES (?, ?, ?)",
      )
      .run(id, channelId, NOW)
  }
  return { id, publicId }
}

function ctx(p: Platform, channelId: number, actorId: number, now = NOW) {
  return {
    platform: p,
    now,
    actor: { type: "admin" as const, id: actorId, permissions: new Set<string>() },
    requestId: "req_notes",
    channelId,
  }
}

describe("customer notes", () => {
  it("adds trimmed notes, lists pinned first then newest, and edits within the window", async () => {
    const { p, channelId, adminId, customer } = await setup()
    const c = ctx(p, channelId, adminId)

    const first = await addCustomerNote(c, {
      customerPublicId: customer.publicId,
      body: "  first  ",
    })
    expect(first).toMatchObject({ body: "first", pinned: false, editedAt: null, authorName: "Ada" })
    const second = await addCustomerNote(c, { customerPublicId: customer.publicId, body: "second" })

    expect(
      await listCustomerNotes(p, { customerPublicId: customer.publicId, channelId }),
    ).toMatchObject([{ body: "second" }, { body: "first" }])
    const pinned = await pinCustomerNote(c, {
      customerPublicId: customer.publicId,
      noteId: first.id,
    })
    expect(pinned.pinned).toBe(true)
    expect(
      (await listCustomerNotes(p, { customerPublicId: customer.publicId, channelId }))[0]?.body,
    ).toBe("first")

    const edited = await editCustomerNote(ctx(p, channelId, adminId, NOW + 1000), {
      customerPublicId: customer.publicId,
      noteId: second.id,
      body: "second edited",
    })
    expect(edited).toMatchObject({ body: "second edited", editedAt: NOW + 1000 })
  })

  it("only the author may edit, and only inside the 15-minute window", async () => {
    const { p, channelId, adminId, customer } = await setup()
    const mine = await addCustomerNote(ctx(p, channelId, adminId), {
      customerPublicId: customer.publicId,
      body: "mine",
    })

    await expect(
      editCustomerNote(ctx(p, channelId, adminId + 99, NOW + 1000), {
        customerPublicId: customer.publicId,
        noteId: mine.id,
        body: "hijack",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    await expect(
      editCustomerNote(ctx(p, channelId, adminId, NOW + CUSTOMER_NOTE_EDIT_WINDOW_MS + 1), {
        customerPublicId: customer.publicId,
        noteId: mine.id,
        body: "late",
      }),
    ).rejects.toMatchObject({ code: "EDIT_WINDOW_EXPIRED" })
  })

  it("rejects a bad body, an unknown/out-of-channel customer and an anonymized customer", async () => {
    const { conn, p, channelId, adminId, customer } = await setup()
    const c = ctx(p, channelId, adminId)
    await expect(
      addCustomerNote(c, { customerPublicId: customer.publicId, body: "   " }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await expect(
      addCustomerNote(c, { customerPublicId: customer.publicId, body: "x".repeat(5001) }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await expect(
      addCustomerNote(c, { customerPublicId: "cus_missing", body: "hi" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })

    const hidden = insertCustomer(conn, channelId, "active", false)
    await expect(
      listCustomerNotes(p, { customerPublicId: hidden.publicId, channelId }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })

    const anonymized = insertCustomer(conn, channelId, "anonymized")
    await expect(
      addCustomerNote(c, { customerPublicId: anonymized.publicId, body: "nope" }),
    ).rejects.toMatchObject({ code: "CONFLICT" })
  })

  it("hard-deletes a note and writes one audit row per change", async () => {
    const { conn, p, channelId, adminId, customer } = await setup()
    const c = ctx(p, channelId, adminId)
    const note = await addCustomerNote(c, { customerPublicId: customer.publicId, body: "bye" })
    await deleteCustomerNote(c, { customerPublicId: customer.publicId, noteId: note.id })

    expect(await listCustomerNotes(p, { customerPublicId: customer.publicId, channelId })).toEqual(
      [],
    )
    const count = conn
      .prepare("SELECT count(*) FROM audit_log WHERE entity_type = 'customer_note'")
      .pluck()
      .get() as number
    expect(count).toBe(2)
  })
})
