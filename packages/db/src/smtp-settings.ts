import { eq } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import { encryptSecret, decryptSecret } from "./crypto";

export interface SmtpSettingsRow {
  host: string; port: number; secure: boolean;
  username: string | null; hasPassword: boolean;
  fromName: string | null; fromEmail: string | null; active: boolean;
}
export interface SmtpSettingsInput {
  host: string; port: number; secure: boolean;
  username?: string | null; password?: string; // password boş → mevcut korunur
  fromName?: string | null; fromEmail?: string | null; active: boolean;
}
export interface SmtpCredentials {
  host: string; port: number; secure: boolean;
  username: string | null; password: string | null;
  fromName: string | null; fromEmail: string | null; active: boolean;
}

export async function getSmtpSettings(tenantId: string): Promise<SmtpSettingsRow | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select().from(schema.smtpSettings).where(eq(schema.smtpSettings.tenantId, tenantId)).limit(1);
    if (!r) return null;
    return {
      host: r.host, port: r.port, secure: r.secure, username: r.username,
      hasPassword: !!r.passwordEnc, fromName: r.fromName, fromEmail: r.fromEmail, active: r.active,
    };
  });
}

/** Gönderim için çözülmüş SMTP kimliği (parola dahil). Sunucu tarafı — client'a dönmez. */
export async function getSmtpCredentials(tenantId: string): Promise<SmtpCredentials | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select().from(schema.smtpSettings).where(eq(schema.smtpSettings.tenantId, tenantId)).limit(1);
    if (!r) return null;
    return {
      host: r.host, port: r.port, secure: r.secure, username: r.username,
      password: r.passwordEnc ? decryptSecret(r.passwordEnc) : null,
      fromName: r.fromName, fromEmail: r.fromEmail, active: r.active,
    };
  });
}

/** Tenant SMTP ayarını upsert eder. password boş/undefined ise mevcut şifreli parola korunur. */
export async function saveSmtpSettings(tenantId: string, input: SmtpSettingsInput): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    const [existing] = await tx.select({ id: schema.smtpSettings.id }).from(schema.smtpSettings).where(eq(schema.smtpSettings.tenantId, tenantId)).limit(1);
    const set: Record<string, unknown> = {
      host: input.host, port: input.port, secure: input.secure,
      username: input.username ?? null, fromName: input.fromName ?? null, fromEmail: input.fromEmail ?? null,
      active: input.active, updatedAt: new Date(),
    };
    if (input.password !== undefined && input.password !== "") set.passwordEnc = encryptSecret(input.password);
    if (existing) {
      await tx.update(schema.smtpSettings).set(set).where(eq(schema.smtpSettings.id, existing.id));
    } else {
      await tx.insert(schema.smtpSettings).values({ tenantId, ...set } as typeof schema.smtpSettings.$inferInsert);
    }
  });
}
