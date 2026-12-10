import { z } from "zod"

/**
 * Environment variables are read **only** here (`03-cekirdek/07-yapilandirma` §11): `core` and `db`
 * never see the global `env`. `OPENMERS_DB` is the SQLite file path; when `OPENMERS_MIGRATIONS_DIR`
 * is set, startup applies pending migrations from it (§6.10). Without a KEK the vault is dormant
 * (item 11); startup does not fail.
 */
export const envSchema = z.object({
  OPENMERS_DB: z.string().min(1),
  /** Directory of `NNNN_*.sql` migration files; unset = migrations are expected to be applied already. */
  OPENMERS_MIGRATIONS_DIR: z.string().min(1).optional(),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  // Signing secret of the admin session cookie (Better Auth `secret`); startup fails without it.
  OPENMERS_AUTH_SECRET: z
    .string()
    .min(32, "OPENMERS_AUTH_SECRET en az 32 karakter olmalı (ör. `openssl rand -base64 32`)"),
  /** Public origin of the API (e.g. `https://shop.example.com`), Better Auth `baseURL`; unset = inferred per request. */
  OPENMERS_PUBLIC_URL: z.string().url().optional(),
  /** Admin SPA build directory (Vite `dist`); unset = `/admin` is not served by the Node entry. */
  OPENMERS_ADMIN_DIR: z.string().min(1).optional(),
  /** Storefront build directory (`@astrojs/node` `dist`); unset = the storefront is not served. */
  OPENMERS_STOREFRONT_DIR: z.string().min(1).optional(),
  /** SMTP relay URL (`smtp://` or `smtps://`); set together with OPENMERS_EMAIL_FROM to enable e-mail. */
  OPENMERS_SMTP_URL: z.string().min(1).optional(),
  /** Sender address for notification e-mail; set together with OPENMERS_SMTP_URL. */
  OPENMERS_EMAIL_FROM: z.string().min(1).optional(),
  OPENMERS_KEK: z
    .string()
    .min(32, "OPENMERS_KEK en az 32 karakter olmalı (ör. `openssl rand -base64 32`)")
    .optional(), // HKDF is not a password KDF: a weak KEK is open to brute force,
  // Media storage driver (12-medya): `local` disk (default) or `s3` (AWS S3 and S3-compatible, R2 included).
  OPENMERS_STORAGE: z.enum(["local", "s3"]).default("local"),
  OPENMERS_STORAGE_DIR: z.string().min(1).default("data/uploads"),
  /** Public origin of the API (local links) or the CDN/bucket domain serving `public/` keys (s3). */
  OPENMERS_MEDIA_URL: z.string().url().optional(),
  OPENMERS_S3_ENDPOINT: z.string().url().optional(),
  OPENMERS_S3_REGION: z.string().min(1).default("auto"),
  OPENMERS_S3_BUCKET: z.string().min(1).optional(),
  OPENMERS_S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  OPENMERS_S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  OPENMERS_S3_PATH_STYLE: z.enum(["true", "false"]).default("true"),
  // Agent LLM (07-istemciler/05-agentic-builder §8.2): any OpenAI-compatible Chat Completions endpoint.
  // Unset base URL or model = agent off (the chat shows a notice). Example local router:
  // OPENMERS_LLM_BASE_URL=http://localhost:20128/v1  OPENMERS_LLM_MODEL=ocg/deepseek-v4.1-flash
  OPENMERS_LLM_BASE_URL: z.string().url().optional(),
  OPENMERS_LLM_API_KEY: z.string().min(1).optional(),
  OPENMERS_LLM_MODEL: z.string().min(1).optional(),
  OPENMERS_LLM_REASONING_EFFORT: z.enum(["low", "high", "max"]).default("high"),
  // Dev/test only: allow localhost/private webhook targets (SSRF guard off). Default off; never set in production.
  /** External tax HTTP endpoint; HTTPS required except localhost. Unset = adapter off. */
  OPENMERS_EXTERNAL_TAX_URL: z.string().url().optional(),
  /** Bearer token for the external tax endpoint; never logged. */
  OPENMERS_EXTERNAL_TAX_TOKEN: z.string().min(1).optional(),
  /** Set to 1 only when every request reaches this server through Cloudflare. */
  OPENMERS_BEHIND_CLOUDFLARE: z
    .enum(["0", "1"])
    .default("0")
    .transform((value) => value === "1"),
  /** Addresses/CIDRs allowed to set forwarding headers; unset = local and private peers. */
  OPENMERS_TRUSTED_PROXIES: z.string().optional(),
  OPENMERS_WEBHOOK_ALLOW_PRIVATE: z
    .enum(["0", "1"])
    .default("0")
    .transform((value) => value === "1"),
})

export type Env = z.infer<typeof envSchema>

export class EnvError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "EnvError"
  }
}

/** Validates and returns; if invalid, a single error with details (which variable, what is expected). */
export function readEnv(source: Record<string, string | undefined> = process.env): Env {
  // `KEY=` in an env file or compose means "not set", not "set to an empty string".
  const set = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ""))
  const parsed = envSchema.safeParse(set)
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(kök)"}: ${issue.message}`)
      .join("; ")
    throw new EnvError(`ortam değişkenleri geçersiz: ${detail}`)
  }
  return parsed.data
}
