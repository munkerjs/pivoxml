import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { getDb } from "@velocity/db";
import { authenticate } from "@velocity/auth";
import { authConfig } from "./auth.config";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      authorize: async (creds) => {
        const email = creds?.email as string | undefined;
        const password = creds?.password as string | undefined;
        if (!email || !password) return null;
        const principal = await authenticate(getDb(), email, password);
        if (!principal) return null;
        return {
          id: principal.userId,
          email: principal.email,
          isPlatformAdmin: principal.isPlatformAdmin,
          memberships: principal.memberships,
        };
      },
    }),
  ],
});
