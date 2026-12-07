import { betterAuth } from 'better-auth'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { nextCookies } from 'better-auth/next-js'
import { prisma } from './prisma'
import { sendEmail, actionEmail } from './email'

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail(
        actionEmail(user.email, 'Reset your password', 'Someone asked to reset the password for your account.', 'Reset password', url)
      )
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true, // resend the link if an unverified user tries to sign in
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail(
        actionEmail(user.email, 'Verify your email', 'Confirm your email address to finish creating your account.', 'Verify email', url)
      )
    },
  },
  user: {
    // Needs the current password; deleting the user also deletes their collection and wish list (cascade)
    deleteUser: { enabled: true },
  },
  // Must stay last: lets server actions and route handlers set auth cookies
  plugins: [nextCookies()],
})
