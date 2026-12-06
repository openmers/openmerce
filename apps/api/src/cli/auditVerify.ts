#!/usr/bin/env node
import { pathToFileURL } from "node:url"
import {
  type Db,
  isDemoMode,
  type Kek,
  requireKek,
  type Storage,
  verifyChain,
} from "@openmers/core"
import { envSchema } from "../platform/env"
import { openNodeSqlite } from "../platform/node/sqlite"
import { storageFromEnv } from "../platform/node/storage"

export type AuditVerifyArgs = { from?: number; to?: number }

function seqValue(flag: string, raw: string | undefined): number {
  const value = Number(raw)
  if (raw === undefined || !Number.isInteger(value) || value < 1) {
    throw new Error(`${flag} needs a positive integer seq`)
  }
  return value
}

/** `openmers audit verify [--from <seq>] [--to <seq>]`. */
export function parseAuditVerifyArgs(argv: readonly string[]): AuditVerifyArgs {
  const args: AuditVerifyArgs = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ""
    const eq = arg.indexOf("=")
    const flag = eq === -1 ? arg : arg.slice(0, eq)
    const inline = eq === -1 ? undefined : arg.slice(eq + 1)
    if (flag !== "--from" && flag !== "--to") throw new Error(`unknown argument: ${arg}`)
    const value = inline ?? argv[i + 1]
    if (inline === undefined) i += 1
    args[flag === "--from" ? "from" : "to"] = seqValue(flag, value)
  }
  if (args.from !== undefined && args.to !== undefined && args.from > args.to) {
    throw new Error("--from cannot be greater than --to")
  }
  return args
}

const NO_KEK = "anchors not verified: vault asleep (no KEK)"

function dayLabel(day: number): string {
  return new Date(day).toISOString().slice(0, 10)
}

/** Prints the result; 0 when chain and anchors are intact, 1 on the first break. */
export async function runAuditVerify(
  db: Db,
  args: AuditVerifyArgs = {},
  log: (line: string) => void = console.log,
  kek?: Kek,
  storage?: Storage,
): Promise<number> {
  const result = await verifyChain(db, { ...args, kek, storage })
  const range =
    args.from === undefined && args.to === undefined
      ? ""
      : ` (seq ${args.from ?? "first"}..${args.to ?? "last"})`

  if (result.ok) {
    const anchors =
      result.anchors === undefined
        ? NO_KEK
        : `anchors ok: ${result.anchors.checked} anchor(s) verified`
    log(`audit chain ok: ${result.checked} row(s) verified${range}; ${anchors}`)
    return 0
  }

  const bad = result.anchors?.firstBad
  if (result.firstBadSeq === undefined && bad !== undefined) {
    log(
      `audit anchor broken for day ${dayLabel(bad.day)} at seq ${bad.lastSeq}: ${bad.reason}; ` +
        `chain ok: ${result.checked} row(s) verified${range}`,
    )
    return 1
  }

  const anchors = kek === undefined || kek === "" ? NO_KEK : "anchors not verified: chain is broken"
  log(
    `audit chain broken at seq ${result.firstBadSeq}: ` +
      `${result.checked} row(s) verified first${range}; ${anchors}`,
  )
  return 1
}

/**
 * The CLI is the composition root: it validates the KEK and hands it to `features/secrets`, which
 * owns the demo-mode rule. Core code never reads the environment.
 */
function kekFromEnv(): Kek | undefined {
  const raw = process.env.OPENMERS_KEK === "" ? undefined : process.env.OPENMERS_KEK
  const parsed = envSchema.pick({ OPENMERS_KEK: true }).safeParse({ OPENMERS_KEK: raw })
  if (!parsed.success) throw new Error("OPENMERS_KEK is invalid (minimum 32 characters)")
  const secrets = { kek: parsed.data.OPENMERS_KEK }
  return isDemoMode({ secrets }) ? undefined : requireKek({ secrets })
}

/**
 * Storage for archive proof. The CLI is not the server: unrelated required variables (the session
 * secret) fall back to a fixed non-secret value because reading an archive never signs a URL.
 */
function storageFromCliEnv(): Storage | undefined {
  const source: Record<string, string | undefined> = { ...process.env }
  source.OPENMERS_DB ??= "cli"
  source.OPENMERS_AUTH_SECRET ??= "openmers-cli-archive-read-000000000000"
  const parsed = envSchema.safeParse(source)
  if (!parsed.success) return undefined
  try {
    return storageFromEnv(parsed.data).storage
  } catch {
    return undefined
  }
}

export async function main(
  argv: readonly string[] = process.argv.slice(2),
  log: (line: string) => void = console.log,
  error: (line: string) => void = console.error,
): Promise<number> {
  // One-shot operator command: only the database path and the vault KEK are required. Storage is
  // optional: without it an unpruned chain still verifies, but a pruned head has no archive proof.
  const path = process.env.OPENMERS_DB
  if (!path) {
    error("OPENMERS_DB is not set")
    return 2
  }

  let args: AuditVerifyArgs
  let kek: Kek | undefined
  let storage: Storage | undefined
  try {
    args = parseAuditVerifyArgs(argv)
    kek = kekFromEnv()
    storage = storageFromCliEnv()
  } catch (cause) {
    error(cause instanceof Error ? cause.message : String(cause))
    return 2
  }

  const sqlite = openNodeSqlite(path)
  try {
    return await runAuditVerify(sqlite.db, args, log, kek, storage)
  } finally {
    sqlite.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main()
}
