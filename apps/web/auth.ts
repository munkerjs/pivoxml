import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { getDb } from "@velocity/db";
import { authenticate, type MembershipInfo } from "@velocity/auth";

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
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
  callbacks: {
    jwt: ({ token, user }) => {
      if (user) {
        token.isPlatformAdmin = (user as { isPlatformAdmin: boolean }).isPlatformAdmin;
        token.memberships = (user as { memberships: MembershipInfo[] }).memberships;
      }
      return token;
    },
    session: ({ session, token }) => {
      (session.user as { id?: string }).id = token.sub as string;
      (session.user as { isPlatformAdmin?: boolean }).isPlatformAdmin =
        token.isPlatformAdmin as boolean;
      (session.user as { memberships?: MembershipInfo[] }).memberships =
        (token.memberships as MembershipInfo[]) ?? [];
      return session;
    },
  },
});
