import type { AdminAuth } from "./adminAuth"
import type { CustomerAuth } from "./customerAuth"

type CredentialAuth = AdminAuth | CustomerAuth

/**
 * Sets the password of a Better Auth credential account (`better-auth/crypto` `hashPassword` output).
 * Accepting an invite or resetting a password proves the right to write the password with a core
 * one-time token; hashing and the account write stay in Better Auth, as the core functions expect.
 */
export async function setCredentialPassword(
  auth: CredentialAuth,
  userId: string,
  passwordHash: string,
): Promise<void> {
  const { internalAdapter } = await auth.$context
  const account = await internalAdapter.findCredentialAccount(userId)
  if (account) {
    await internalAdapter.updatePassword(userId, passwordHash)
    return
  }
  await internalAdapter.createAccount({
    userId,
    providerId: "credential",
    accountId: userId,
    password: passwordHash,
  })
}
