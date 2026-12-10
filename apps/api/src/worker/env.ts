import type { S3Credentials } from "@openmers/core"
import { z } from "zod"

/**
 * Worker configuration (`03-cekirdek/07-yapilandirma` §11, `01-platform-arayuzu` §11): the Worker
 * `env` object is validated here, once per invocation, and nowhere else. Bindings are not env vars;
 * only string values are parsed. Secrets are set with `wrangler secret`, never in `wrangler.jsonc`.
 */
export const workerEnvSchema = z.object({
  // Admin session signing secret (Better Auth `secret`); startup fails without it.
  OPENMERS_AUTH_SECRET: z
    .string()
    .min(
      32,
      "OPENMERS_AUTH_SECRET must be at least 32 characters (e.g. `openssl rand -base64 32`)",
    ),
  /** Public origin of the API (Better Auth `baseURL`); unset = inferred per request. */
  OPENMERS_PUBLIC_URL: z.string().url().optional(),
  /** Vault key; without it the vault is dormant (item 11). */
  OPENMERS_KEK: z
    .string()
    .min(32, "OPENMERS_KEK must be at least 32 characters (e.g. `openssl rand -base64 32`)")
    .optional(),
  /** Public origin serving `public/` R2 keys; required only when a public URL is requested. */
  OPENMERS_MEDIA_URL: z.string().url().optional(),
  // R2 S3 API credentials: the binding cannot presign, so signed links need these four.
  OPENMERS_S3_ENDPOINT: z.string().url().optional(),
  OPENMERS_S3_REGION: z.string().min(1).default("auto"),
  OPENMERS_S3_BUCKET: z.string().min(1).optional(),
  OPENMERS_S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  OPENMERS_S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  OPENMERS_S3_PATH_STYLE: z.enum(["true", "false"]).default("true"),
  /** External tax HTTP endpoint; HTTPS required except localhost. Unset = adapter off. */
  OPENMERS_EXTERNAL_TAX_URL: z.string().url().optional(),
  /** Bearer token for the external tax endpoint; never logged. */
  OPENMERS_EXTERNAL_TAX_TOKEN: z.string().min(1).optional(),
})

export type WorkerConfig = z.infer<typeof workerEnvSchema>

export class WorkerConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "WorkerConfigError"
  }
}

const S3_NAMES = [
  "OPENMERS_S3_ENDPOINT",
  "OPENMERS_S3_BUCKET",
  "OPENMERS_S3_ACCESS_KEY_ID",
  "OPENMERS_S3_SECRET_ACCESS_KEY",
] as const

/** Validates the Worker `env`; an empty string means "not set", as in a dashboard var left blank. */
export function readWorkerEnv(source: Record<string, unknown>): WorkerConfig {
  const strings: Record<string, string> = {}
  for (const [key, value] of Object.entries(source)) {
    if (typeof value === "string" && value !== "") strings[key] = value
  }
  const parsed = workerEnvSchema.safeParse(strings)
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ")
    throw new WorkerConfigError(`invalid Worker environment: ${detail}`)
  }
  return parsed.data
}

/**
 * S3 credentials for R2 presigning. All four must be present: anything less leaves signed links
 * disabled (`r2Storage.signedUrl` then names the missing configuration instead of guessing).
 */
export function r2S3Credentials(config: WorkerConfig): S3Credentials | undefined {
  if (S3_NAMES.some((name) => config[name] === undefined)) return undefined
  return {
    endpoint: config.OPENMERS_S3_ENDPOINT as string,
    region: config.OPENMERS_S3_REGION,
    bucket: config.OPENMERS_S3_BUCKET as string,
    accessKeyId: config.OPENMERS_S3_ACCESS_KEY_ID as string,
    secretAccessKey: config.OPENMERS_S3_SECRET_ACCESS_KEY as string,
    pathStyle: config.OPENMERS_S3_PATH_STYLE === "true",
  }
}
