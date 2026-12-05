import { appInstallations } from "@openmers/db"
import { desc } from "drizzle-orm"
import type { Platform } from "../../../platform"
import type { AppInstallationRow } from "../types"

/** Every installation, newest first (uninstalled rows included so the admin sees the history). */
export async function listApps(p: Pick<Platform, "db">): Promise<AppInstallationRow[]> {
  return p.db.select().from(appInstallations).orderBy(desc(appInstallations.createdAt))
}
