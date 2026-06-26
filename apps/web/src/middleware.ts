import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";
import type { MembershipInfo } from "@velocity/auth";

const { auth } = NextAuth(authConfig);

// Public (no session required). Slice 2 adds the marketing + register + legal paths.
const PUBLIC_PREFIXES = ["/login", "/api/auth"];

export default auth((req) => {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next();
  if (!req.auth) return NextResponse.redirect(new URL("/login", req.nextUrl));
  const memberships = (req.auth.user as { memberships?: MembershipInfo[] }).memberships ?? [];
  if (memberships.length === 0) return NextResponse.redirect(new URL("/login", req.nextUrl));
  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|assets|.*\\..*).*)"],
};
