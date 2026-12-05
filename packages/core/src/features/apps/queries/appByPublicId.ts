import { appInstallations } from "@openmers/db"
import { and, eq } from "drizzle-orm"
import type { Platform } from "../../../platform"
import type { AppInstallationRow } from "../types"

/** An `active` installation by public id (`app_`); uninstalled rows are not returned. */
export async function appByPublicId(
  p: Pick<Platform, "db">,
  publicId: string,
): Promise<AppInstallationRow | null> {
  const [row] = await p.db
    .select()
    .from(appInstallations)
    .where(and(eq(appInstallations.publicId, publicId), eq(appInstallations.status, "active")))
    .limit(1)
  return row ?? null
}
