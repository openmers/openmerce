import { addressesRouter } from "./addresses"
import { signIn, signOut, signUp, verifyEmail } from "./auth"
import { getMe } from "./me"
import { confirmReset, requestReset } from "./passwordReset"

/** Shop account router: same shape as `contract.shop.account`. */
export const accountRouter = {
  auth: {
    signUp,
    verifyEmail,
    signIn,
    signOut,
    requestPasswordReset: requestReset,
    confirmPasswordReset: confirmReset,
  },
  me: getMe,
  addresses: addressesRouter,
}
