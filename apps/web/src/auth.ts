import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { getDb, getGoogleAuthConfig } from "@velocity/db";
import { authenticate, principalByEmail, principalByUserId } from "@velocity/auth";
import { authConfig } from "./auth.config";
import { verifyImpersonationToken } from "./lib/impersonation";

const credentialsProvider = Credentials({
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
});

// Müşteri yerine giriş: admin'in ürettiği imzalı token ile şifresiz oturum açılır.
const impersonateProvider = Credentials({
  id: "impersonate",
  credentials: { token: {} },
  authorize: async (creds) => {
    const v = verifyImpersonationToken(String(creds?.token ?? ""));
    if (!v) return null;
    const principal = await principalByUserId(getDb(), v.userId);
    if (!principal) return null;
    return {
      id: principal.userId,
      email: principal.email,
      isPlatformAdmin: false, // impersonation'da admin yetkisi TAŞINMAZ
      memberships: principal.memberships,
      impersonatedBy: v.adminEmail,
    };
  },
});

// Lazy init: Google istemci kimliği panelden (Genel Ayarlar) yönetildiği için
// sağlayıcı listesi her istekte DB'den kurulur; Google tanımlı değilse yalnız Credentials kalır.
export const { handlers, auth, signIn, signOut } = NextAuth(async () => {
  const google = await getGoogleAuthConfig().catch(() => null);
  return {
    ...authConfig,
    providers: [
      credentialsProvider,
      impersonateProvider,
      ...(google ? [Google({ clientId: google.clientId, clientSecret: google.clientSecret, allowDangerousEmailAccountLinking: true })] : []),
    ],
    callbacks: {
      ...authConfig.callbacks,
      // Google girişi: yalnız kayıtlı e-postalar girebilir; principal bilgisi jwt'ye taşınır.
      signIn: async ({ user, account }) => {
        if (account?.provider !== "google") return true;
        if (!user.email) return false;
        const principal = await principalByEmail(getDb(), user.email);
        return !!principal;
      },
      jwt: async ({ token, user, account }) => {
        if (user && account?.provider === "google" && user.email) {
          const principal = await principalByEmail(getDb(), user.email);
          if (principal) {
            token.sub = principal.userId;
            token.isPlatformAdmin = principal.isPlatformAdmin;
            token.memberships = principal.memberships;
          }
          return token;
        }
        return authConfig.callbacks.jwt({ token, user } as Parameters<typeof authConfig.callbacks.jwt>[0]);
      },
    },
  };
});
