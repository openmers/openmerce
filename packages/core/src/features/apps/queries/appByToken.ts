import { appInstallations } from "@openmers/db"
import { and, eq } from "drizzle-orm"
import type { Platform } from "../../../platform"
import { hashAppToken } from "../token"
import type { AppInstallationRow } from "../types"

/**
 * Resolves a bearer app token (`Authorization: Bearer oma_…`, later slice). The lookup is by SHA-256
 * digest and only an `active` installation is accepted; an uninstalled row keeps its hash but never matches.
 * `token_last_used_at` is deliberately not written here (the sparse-write policy lives with the auth slice).
 */
export async function appByToken(
  p: Pick<Platform, "db">,
  token: string,
): Promise<AppInstallationRow | null> {
  if (!token.startsWith("oma_")) return null
  const [row] = await p.db
    .select()
    .from(appInstallations)
    .where(
      and(
        eq(appInstallations.tokenHash, await hashAppToken(token)),
        eq(appInstallations.status, "active"),
      ),
    )
    .limit(1)
  return row ?? null
}
