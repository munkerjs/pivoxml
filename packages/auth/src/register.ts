import { eq } from "drizzle-orm";
import { schema, type Database } from "@velocity/db";
import { hashPassword } from "./password";
import type { Principal } from "./types";

const DOC_VERSION = "1.0";

export interface RegisterInput {
  fullName: string;
  companyName: string;
  email: string;
  phone?: string;
  password: string;
  consents: { kvkk: boolean; privacy: boolean; commercialMessage: boolean };
  ip?: string;
}

/** Lowercase ASCII slug; Turkish letters folded; non-alphanumerics to hyphens. */
export function slugify(input: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" };
  return (
    input
      .toLowerCase()
      .replace(/[çğıöşü]/g, (c) => map[c] ?? c)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "tenant"
  );
}

/** Create a new tenant + owner user + consent records in one transaction.
 * Uses the admin (superuser) db handle, which bypasses RLS, for the initial writes. */
export async function registerTenantOwner(db: Database, input: RegisterInput): Promise<Principal> {
  if (!input.consents.kvkk || !input.consents.privacy) {
    throw new Error("REQUIRED_CONSENT_MISSING");
  }

  const existing = await db.query.users.findFirst({ where: eq(schema.users.email, input.email) });
  if (existing) throw new Error("EMAIL_TAKEN");

  const baseSlug = slugify(input.companyName);
  let slug = baseSlug;
  for (let i = 0; i < 5; i++) {
    const clash = await db.query.tenants.findFirst({ where: eq(schema.tenants.slug, slug) });
    if (!clash) break;
    slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const passwordHash = await hashPassword(input.password);

  return db.transaction(async (tx) => {
    const [tenant] = await tx
      .insert(schema.tenants)
      .values({ name: input.companyName, slug, status: "onboarding" })
      .returning();
    const [user] = await tx
      .insert(schema.users)
      .values({ email: input.email, name: input.fullName, phone: input.phone ?? null, passwordHash })
      .returning();
    await tx.insert(schema.memberships).values({ tenantId: tenant.id, userId: user.id, role: "owner" });
    await tx.insert(schema.consents).values([
      { tenantId: tenant.id, userId: user.id, documentType: "kvkk", documentVersion: DOC_VERSION, accepted: true, ip: input.ip ?? null },
      { tenantId: tenant.id, userId: user.id, documentType: "privacy", documentVersion: DOC_VERSION, accepted: true, ip: input.ip ?? null },
      { tenantId: tenant.id, userId: user.id, documentType: "commercial_message", documentVersion: DOC_VERSION, accepted: input.consents.commercialMessage, ip: input.ip ?? null },
    ]);
    return {
      userId: user.id,
      email: user.email,
      isPlatformAdmin: user.isPlatformAdmin,
      memberships: [{ tenantId: tenant.id, tenantSlug: slug, role: "owner" }],
    };
  });
}
