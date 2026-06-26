import { eq } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";
import { encryptSecret, decryptSecret } from "./crypto";

const SINGLETON_ID = "00000000-0000-0000-0000-000000000001";

export interface PlatformSettingsView {
  siteName: string;
  logoUrl: string | null;
  contactEmail: string | null;
  registrationOpen: boolean;
  requireEmailVerification: boolean;
  defaultLocale: string;
  defaultCurrency: string;
  exchangeRateSource: string;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpUser: string | null;
  smtpFrom: string | null;
  anthropicKeySet: boolean;
  smtpPassSet: boolean;
}

export interface PlatformSettingsPatch {
  siteName?: string;
  logoUrl?: string | null;
  contactEmail?: string | null;
  registrationOpen?: boolean;
  requireEmailVerification?: boolean;
  defaultLocale?: string;
  defaultCurrency?: string;
  exchangeRateSource?: string;
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpUser?: string | null;
  smtpFrom?: string | null;
  anthropicApiKey?: string; // plaintext; empty/undefined keeps existing
  smtpPass?: string;
}

async function ensureRow(db: Database) {
  const found = await db.query.platformSettings.findFirst({
    where: eq(schema.platformSettings.id, SINGLETON_ID),
  });
  if (found) return found;
  const [created] = await db
    .insert(schema.platformSettings)
    .values({ id: SINGLETON_ID })
    .returning();
  return created;
}

export async function getPlatformSettings(db: Database = getDb()): Promise<PlatformSettingsView> {
  const r = await ensureRow(db);
  return {
    siteName: r.siteName,
    logoUrl: r.logoUrl,
    contactEmail: r.contactEmail,
    registrationOpen: r.registrationOpen,
    requireEmailVerification: r.requireEmailVerification,
    defaultLocale: r.defaultLocale,
    defaultCurrency: r.defaultCurrency,
    exchangeRateSource: r.exchangeRateSource,
    smtpHost: r.smtpHost,
    smtpPort: r.smtpPort,
    smtpUser: r.smtpUser,
    smtpFrom: r.smtpFrom,
    anthropicKeySet: !!r.anthropicApiKeyEnc,
    smtpPassSet: !!r.smtpPassEnc,
  };
}

export async function updatePlatformSettings(
  patch: PlatformSettingsPatch,
  db: Database = getDb(),
): Promise<void> {
  await ensureRow(db);
  const set: Record<string, unknown> = { updatedAt: new Date() };
  const plain: (keyof PlatformSettingsPatch)[] = [
    "siteName", "logoUrl", "contactEmail", "registrationOpen", "requireEmailVerification",
    "defaultLocale", "defaultCurrency", "exchangeRateSource",
    "smtpHost", "smtpPort", "smtpUser", "smtpFrom",
  ];
  for (const f of plain) if (patch[f] !== undefined) set[f] = patch[f];
  if (patch.anthropicApiKey) set.anthropicApiKeyEnc = encryptSecret(patch.anthropicApiKey);
  if (patch.smtpPass) set.smtpPassEnc = encryptSecret(patch.smtpPass);
  await db.update(schema.platformSettings).set(set).where(eq(schema.platformSettings.id, SINGLETON_ID));
}

export async function getDecryptedSecret(
  field: "anthropicApiKey" | "smtpPass",
  db: Database = getDb(),
): Promise<string | null> {
  const r = await ensureRow(db);
  const enc = field === "anthropicApiKey" ? r.anthropicApiKeyEnc : r.smtpPassEnc;
  return enc ? decryptSecret(enc) : null;
}
