import { expect, test } from "vitest";
import { resolveTenantAccess } from "../src/tenantAccess";
import type { MembershipInfo } from "../src/types";

const memberships: MembershipInfo[] = [
  { tenantId: "t1", tenantSlug: "acme", role: "owner" },
  { tenantId: "t2", tenantSlug: "globex", role: "viewer" },
];

test("returns the matching membership for an accessible slug", () => {
  expect(resolveTenantAccess(memberships, "globex")).toEqual({
    tenantId: "t2", tenantSlug: "globex", role: "viewer",
  });
});

test("returns null when the user has no membership in the slug", () => {
  expect(resolveTenantAccess(memberships, "initech")).toBeNull();
});
