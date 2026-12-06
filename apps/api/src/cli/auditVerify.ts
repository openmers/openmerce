#!/usr/bin/env node
import { pathToFileURL } from "node:url"
import { type Db, verifyChain } from "@openmers/core"
import { openNodeSqlite } from "../platform/node/sqlite"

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

const ANCHORS_NOTE = "anchors not verified (anchor.ts is not implemented)"

/** Prints the result; 0 when intact, 1 on the first break. */
export async function runAuditVerify(
  db: Db,
  args: AuditVerifyArgs = {},
  log: (line: string) => void = console.log,
): Promise<number> {
  const result = await verifyChain(db, args)
  const range =
    args.from === undefined && args.to === undefined
      ? ""
      : ` (seq ${args.from ?? "first"}..${args.to ?? "last"})`

  if (result.ok) {
    log(`audit chain ok: ${result.checked} row(s) verified${range}; ${ANCHORS_NOTE}`)
    return 0
  }
  log(
    `audit chain broken at seq ${result.firstBadSeq}: ` +
      `${result.checked} row(s) verified first${range}; ${ANCHORS_NOTE}`,
  )
  return 1
}

export async function main(
  argv: readonly string[] = process.argv.slice(2),
  log: (line: string) => void = console.log,
  error: (line: string) => void = console.error,
): Promise<number> {
  // One-shot operator command: it reads only the database path, so unrelated startup secrets are not required.
  const path = process.env.OPENMERS_DB
  if (!path) {
    error("OPENMERS_DB is not set")
    return 2
  }

  let args: AuditVerifyArgs
  try {
    args = parseAuditVerifyArgs(argv)
  } catch (cause) {
    error(cause instanceof Error ? cause.message : String(cause))
    return 2
  }

  const sqlite = openNodeSqlite(path)
  try {
    return await runAuditVerify(sqlite.db, args, log)
  } finally {
    sqlite.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main()
}
