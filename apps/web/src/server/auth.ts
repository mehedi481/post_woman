import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@post-woman/shared";
import { db } from "@/server/db";
import { serverEnv } from "@/server/env";
import { emailProvider } from "@/server/email";
import { resetPasswordEmail, verificationEmail } from "@/server/email/templates";
import { logger } from "@/server/logger";
import { provisionDefaultWorkspace } from "@/server/workspaces/service";

const env = serverEnv();

export const auth = betterAuth({
  appName: "POST_WOMAN",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.BETTER_AUTH_URL],
  database: prismaAdapter(db(), { provider: "mysql", transaction: true }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: PASSWORD_MIN_LENGTH,
    maxPasswordLength: PASSWORD_MAX_LENGTH,
    requireEmailVerification: env.AUTH_REQUIRE_EMAIL_VERIFICATION,
    autoSignIn: !env.AUTH_REQUIRE_EMAIL_VERIFICATION,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await emailProvider().send(resetPasswordEmail(user.email, user.name, url));
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: env.AUTH_REQUIRE_EMAIL_VERIFICATION,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await emailProvider().send(verificationEmail(user.email, user.name, url));
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh expiry at most once a day
  },

  rateLimit: {
    enabled: env.NODE_ENV !== "test",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-up/email": { window: 60, max: env.AUTH_SIGNUP_RATE_LIMIT_PER_MINUTE },
      "/request-password-reset": { window: 300, max: 5 },
      "/send-verification-email": { window: 300, max: 5 },
      "/change-password": { window: 60, max: 5 },
    },
  },

  advanced: {
    useSecureCookies: env.BETTER_AUTH_URL.startsWith("https://"),
    cookiePrefix: "post_woman",
  },

  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          // Failure here must not leave the user unable to sign in; the app shell calls
          // ensureDefaultWorkspace() on first load to repair (ADR-014).
          try {
            await provisionDefaultWorkspace({ id: user.id, name: user.name });
          } catch (err) {
            logger.error("default workspace provisioning failed", {
              userId: user.id,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        },
      },
    },
  },

  plugins: [nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;
