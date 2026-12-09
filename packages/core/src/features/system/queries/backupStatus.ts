export type BackupStatus = "configured" | "missing" | "disabled"

/**
 * Config-only backup state from the Docker entrypoint's variables. It says whether replication was set up,
 * not whether it is healthy: the replica's last-write time is not visible to the app.
 */
export function backupStatus(env: Record<string, string | undefined>): BackupStatus {
  if (env.OPENMERS_BACKUP === "off") return "disabled"
  return env.LITESTREAM_REPLICA_URL ? "configured" : "missing"
}
