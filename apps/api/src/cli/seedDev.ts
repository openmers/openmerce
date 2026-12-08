#!/usr/bin/env node
import { randomBytes } from "node:crypto"
import { pathToFileURL } from "node:url"
import type { Env } from "../platform/env"
import { envSchema } from "../platform/env"
import { createNodePlatform } from "../platform/node"
import { applyPendingMigrations } from "../platform/node/migrate"
import { openNodeSqlite } from "../platform/node/sqlite"
import {
  ADMIN_PASSWORD_ENV,
  IYZICO_API_KEY_ENV,
  IYZICO_SECRET_KEY_ENV,
  IYZICO_SEED_ENV,
  SEED,
} from "./seed/constants"
import type { IyzicoSecrets } from "./seed/payments"
import { seedDevRun } from "./seed/run"

const CLI_AUTH_PLACEHOLDER = "openmers-seed-cli-placeholder-0000000000"

/** `OPENMERS_SEED_IYZICO=1` opts into vault writes; both sandbox keys and a KEK are then required. */
function iyzicoSecretsFromEnv(env: Env): IyzicoSecrets | null {
  if (process.env[IYZICO_SEED_ENV] !== "1") return null
  const apiKey = process.env[IYZICO_API_KEY_ENV]
  const secretKey = process.env[IYZICO_SECRET_KEY_ENV]
  if (!apiKey || !secretKey) {
    throw new Error(`${IYZICO_API_KEY_ENV} and ${IYZICO_SECRET_KEY_ENV} are required`)
  }
  if (!env.OPENMERS_KEK) throw new Error("OPENMERS_KEK is required to store sandbox keys")
  return { apiKey, secretKey }
}

function readSeedEnv(): Env {
  const source = Object.fromEntries(
    Object.entries(process.env).filter(([, value]) => value !== undefined && value !== ""),
  )
  // The seed opens no session; only the schema's other required fields need a placeholder.
  source.OPENMERS_AUTH_SECRET ??= CLI_AUTH_PLACEHOLDER
  const parsed = envSchema.safeParse(source)
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ")
    throw new Error(`invalid environment: ${detail}`)
  }
  return parsed.data
}

export async function main(
  log: (line: string) => void = console.log,
  error: (line: string) => void = console.error,
): Promise<number> {
  if (process.env.NODE_ENV === "production") {
    error("seed:dev refuses to run with NODE_ENV=production")
    return 1
  }

  let env: Env
  let password: string
  let generated = false
  let iyzicoSecrets: IyzicoSecrets | null
  try {
    env = readSeedEnv()
    const fromEnv = process.env[ADMIN_PASSWORD_ENV]
    password = fromEnv && fromEnv.length > 0 ? fromEnv : randomBytes(24).toString("base64url")
    generated = !fromEnv
    iyzicoSecrets = iyzicoSecretsFromEnv(env)
  } catch (cause) {
    error(cause instanceof Error ? cause.message : String(cause))
    return 2
  }

  const sqlite = openNodeSqlite(env.OPENMERS_DB)
  try {
    if (env.OPENMERS_MIGRATIONS_DIR) {
      const applied = applyPendingMigrations(sqlite, env.OPENMERS_MIGRATIONS_DIR)
      log(
        applied.length > 0 ? `applied migrations: ${applied.join(", ")}` : "no pending migrations",
      )
    }
    const platform = createNodePlatform({ sqlite, kek: env.OPENMERS_KEK })
    const result = await seedDevRun({
      platform,
      admin: { email: SEED.adminEmail, name: SEED.adminName, password },
      iyzicoSecrets,
      log,
    })
    if (generated && result.adminCreated) {
      log(`dev admin: ${SEED.adminEmail}`)
      log(`generated admin password: ${password}`)
    }
    log("seed:dev done")
    return 0
  } catch (cause) {
    error(cause instanceof Error ? cause.message : String(cause))
    return 1
  } finally {
    sqlite.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main()
}
