import type { NextAuthConfig } from "next-auth";
import type { MembershipInfo } from "@velocity/auth";

// Edge-safe base config: no DB, no native modules. Shared by middleware (Edge)
// and the full server-side auth instance. The Credentials provider (DB + argon2,
// both Node-only) is added in auth.ts.
export const authConfig = {
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [],
  callbacks: {
    jwt: ({ token, user }) => {
      if (user) {
        token.isPlatformAdmin = (user as { isPlatformAdmin: boolean }).isPlatformAdmin;
        token.memberships = (user as { memberships: MembershipInfo[] }).memberships;
        const imp = (user as { impersonatedBy?: string }).impersonatedBy;
        if (imp) token.impersonatedBy = imp;
      }
      return token;
    },
    session: ({ session, token }) => {
      (session.user as { id?: string }).id = token.sub as string;
      (session.user as { isPlatformAdmin?: boolean }).isPlatformAdmin =
        token.isPlatformAdmin as boolean;
      (session.user as { memberships?: MembershipInfo[] }).memberships =
        (token.memberships as MembershipInfo[]) ?? [];
      if (token.impersonatedBy) (session.user as { impersonatedBy?: string }).impersonatedBy = token.impersonatedBy as string;
      return session;
    },
  },
} satisfies NextAuthConfig;
