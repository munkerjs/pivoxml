import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";
import type { MembershipInfo } from "@velocity/auth";

const { auth } = NextAuth(authConfig);

const PUBLIC_EXACT = ["/"];
const PUBLIC_PREFIXES = [
  "/nasil-calisir",
  "/hakkimizda",
  "/fiyatlandirma",
  "/iletisim",
  "/kvkk",
  "/gizlilik",
  "/ticari-ileti",
  "/uyelik-sozlesmesi",
  "/login",
  "/register",
  "/forgot-password",
  "/api/auth",
  // Ödeme sağlayıcı dönüşleri OTURUMSUZ gelir: iyzico tarayıcı POST'u (SameSite çerezsiz) ve
  // PayTR sunucudan sunucuya bildirimi. Login'e yönlendirilirse ödeme asla işlenmez!
  "/api/payments",
  // Dışa Aktar XML feed'leri: alıcı sistemler (pazaryeri/başka site) oturumsuz çeker.
  "/api/export",
  // Sipariş webhook'ları: WooCommerce sunucudan sunucuya POST eder (oturumsuz, HMAC ile doğrulanır).
  "/api/webhooks",
  // Site XML feedleri (Google Merchant / Akakçe): token'lı, oturumsuz çekilir.
  "/api/feeds",
  // Affiliate "Amazon'dan satın al" tıklaması: müşteri sitesinden sendBeacon (imzalı token, oturumsuz).
  "/api/affiliate/click",
  // Baskı dosyası indirme: süreli imzalı belirteç; dilimleyici (Bambu Studio vb.) oturumsuz indirir.
  "/api/print-files",
];

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isPublic =
    PUBLIC_EXACT.includes(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
  if (isPublic) return NextResponse.next();

  if (!req.auth) return NextResponse.redirect(new URL("/login", req.nextUrl));
  const user = req.auth.user as { memberships?: MembershipInfo[]; isPlatformAdmin?: boolean };
  const memberships = user.memberships ?? [];
  if (memberships.length === 0) {
    return NextResponse.redirect(new URL("/login", req.nextUrl));
  }

  // Dükkân sahibi (supplier) = yalnız tedarikçi portalı. Ana panele/admin'e giremez.
  const isSupplier = memberships.every((m) => m.role === "supplier");
  if (pathname.startsWith("/portal")) {
    if (!isSupplier) return NextResponse.redirect(new URL("/dashboard", req.nextUrl));
    return NextResponse.next();
  }
  if (isSupplier) {
    return NextResponse.redirect(new URL("/portal/products", req.nextUrl));
  }

  // Admin area is gated to platform admins.
  if (pathname.startsWith("/admin") && !user.isPlatformAdmin) {
    return NextResponse.redirect(new URL("/dashboard", req.nextUrl));
  }
  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|assets|.*\\..*).*)"],
};
