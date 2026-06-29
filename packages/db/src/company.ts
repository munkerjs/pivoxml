import { eq } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";

export interface CompanyProfileRow {
  id: string; tenantId: string; legalName: string; taxOffice: string; taxNumber: string;
  website: string | null; billingAddress: string; city: string; district: string | null;
  postalCode: string | null; phone: string; email: string; createdAt: Date; updatedAt: Date;
}

export interface CompanyProfileInput {
  tenantId: string; legalName: string; taxOffice: string; taxNumber: string;
  website?: string | null; billingAddress: string; city: string; district?: string | null;
  postalCode?: string | null; phone: string; email: string;
}

export async function upsertCompanyProfile(input: CompanyProfileInput, db: Database = getDb()): Promise<void> {
  const now = new Date();
  await db.insert(schema.companyProfiles).values({
    tenantId: input.tenantId, legalName: input.legalName, taxOffice: input.taxOffice, taxNumber: input.taxNumber,
    website: input.website ?? null, billingAddress: input.billingAddress, city: input.city,
    district: input.district ?? null, postalCode: input.postalCode ?? null, phone: input.phone, email: input.email,
    updatedAt: now,
  }).onConflictDoUpdate({
    target: schema.companyProfiles.tenantId,
    set: {
      legalName: input.legalName, taxOffice: input.taxOffice, taxNumber: input.taxNumber,
      website: input.website ?? null, billingAddress: input.billingAddress, city: input.city,
      district: input.district ?? null, postalCode: input.postalCode ?? null, phone: input.phone, email: input.email,
      updatedAt: now,
    },
  });
}

export async function getCompanyProfile(tenantId: string, db: Database = getDb()): Promise<CompanyProfileRow | undefined> {
  const row = await db.query.companyProfiles.findFirst({ where: eq(schema.companyProfiles.tenantId, tenantId) });
  return row as CompanyProfileRow | undefined;
}
