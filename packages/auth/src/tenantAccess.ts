import type { MembershipInfo } from "./types";

/** Return the membership for `slug` if the principal belongs to it, else null. */
export function resolveTenantAccess(
  memberships: MembershipInfo[],
  slug: string,
): MembershipInfo | null {
  return memberships.find((m) => m.tenantSlug === slug) ?? null;
}
