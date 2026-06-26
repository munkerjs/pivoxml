import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "./auth.config";
import type { MembershipInfo } from "@velocity/auth";

// Edge-safe auth instance (no DB/argon2). Do NOT import runtime values from
// @velocity/auth here — that would pull the native argon2 module into the Edge
// bundle. The tenant-membership check is inlined for the same reason.
const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const { pathname } = req.nextUrl;
  if (!pathname.startsWith("/t/")) return NextResponse.next();

  if (!req.auth) {
    return NextResponse.redirect(new URL("/login", req.nextUrl));
  }
  const slug = pathname.split("/")[2];
  const memberships = (req.auth.user as { memberships?: MembershipInfo[] }).memberships ?? [];
  if (!memberships.some((m) => m.tenantSlug === slug)) {
    return NextResponse.redirect(new URL("/", req.nextUrl));
  }
  return NextResponse.next();
});

export const config = { matcher: ["/t/:path*"] };
