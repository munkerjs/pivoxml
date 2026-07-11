"use server";
// Hesap merkezi: profil, şifre, iletişim tercihleri, fatura bilgileri, KVKK hesap silme talebi.
import { revalidatePath } from "next/cache";
import { eq, and, desc } from "drizzle-orm";
import { getDb, schema, upsertCompanyProfile, markAllNotificationsRead, logAuditEvents } from "@velocity/db";
import { hashPassword, verifyPassword } from "@velocity/auth";
import { auth } from "@/auth";
import { currentTenantId, currentUserId } from "@/lib/tenant";

async function ctx() {
  const [tid, uid] = await Promise.all([currentTenantId(), currentUserId()]);
  return { tid, uid };
}

export async function updateProfileAction(input: { name: string; phone: string }): Promise<{ ok: boolean; error?: string }> {
  const { uid } = await ctx();
  if (!uid) return { ok: false, error: "Oturum bulunamadı." };
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Ad Soyad boş olamaz." };
  await getDb().update(schema.users).set({ name, phone: input.phone.trim() || null }).where(eq(schema.users.id, uid));
  revalidatePath("/settings");
  return { ok: true };
}

export async function changePasswordAction(input: { current: string; next: string; confirm: string }): Promise<{ ok: boolean; error?: string }> {
  const { uid } = await ctx();
  if (!uid) return { ok: false, error: "Oturum bulunamadı." };
  if (input.next.length < 8) return { ok: false, error: "Yeni şifre en az 8 karakter olmalı." };
  if (input.next !== input.confirm) return { ok: false, error: "Yeni şifreler eşleşmiyor." };
  const user = await getDb().query.users.findFirst({ where: eq(schema.users.id, uid) });
  if (!user?.passwordHash || !(await verifyPassword(input.current, user.passwordHash))) {
    return { ok: false, error: "Mevcut şifre hatalı." };
  }
  await getDb().update(schema.users).set({ passwordHash: await hashPassword(input.next) }).where(eq(schema.users.id, uid));
  return { ok: true };
}

/** Ticari ileti (SMS/e-posta kampanya) onayı — her değişiklik yeni consent kaydı olarak saklanır (KVKK izi). */
export async function setCommercialConsentAction(accepted: boolean): Promise<{ ok: boolean; error?: string }> {
  const { tid, uid } = await ctx();
  if (!tid || !uid) return { ok: false, error: "Oturum bulunamadı." };
  await getDb().insert(schema.consents).values({
    tenantId: tid, userId: uid, documentType: "commercial_message", documentVersion: "v1", accepted,
  });
  revalidatePath("/settings");
  return { ok: true };
}

export async function saveBillingAction(input: {
  legalName: string; taxOffice: string; taxNumber: string; website?: string;
  billingAddress: string; city: string; district?: string; postalCode?: string; phone: string; email: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { tid } = await ctx();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  if (!input.legalName.trim() || !input.taxNumber.trim()) return { ok: false, error: "Resmi ünvan ve vergi numarası zorunludur." };
  try {
    await upsertCompanyProfile({
      tenantId: tid,
      legalName: input.legalName.trim(), taxOffice: input.taxOffice.trim(), taxNumber: input.taxNumber.trim(),
      website: input.website?.trim() || null, billingAddress: input.billingAddress.trim(),
      city: input.city.trim(), district: input.district?.trim() || null, postalCode: input.postalCode?.trim() || null,
      phone: input.phone.trim(), email: input.email.trim(),
    }, getDb());
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function markAllReadAction(): Promise<{ ok: boolean }> {
  const { tid, uid } = await ctx();
  if (!tid || !uid) return { ok: false };
  await markAllNotificationsRead(tid, uid);
  revalidatePath("/settings");
  return { ok: true };
}

/** KVKK hesap silme talebi: hesap ASKIYA alınır (erişim kapanır), yönetim kalıcı silme için bilgilendirilir.
 *  Kalıcı veri imhası yasal saklama süreleri gözetilerek yönetim tarafından tamamlanır. */
export async function requestAccountDeletionAction(confirmText: string): Promise<{ ok: boolean; error?: string }> {
  const { tid, uid } = await ctx();
  if (!tid || !uid) return { ok: false, error: "Oturum bulunamadı." };
  if (confirmText.trim().toUpperCase() !== "HESABIMI SİL") return { ok: false, error: 'Onay için kutuya "HESABIMI SİL" yazın.' };
  const session = await auth();
  const role = ((session?.user as { memberships?: { tenantId: string; role: string }[] } | undefined)?.memberships ?? [])
    .find((m) => m.tenantId === tid)?.role;
  if (role !== "owner" && role !== "admin") return { ok: false, error: "Hesap silme talebini yalnız hesap sahibi (owner/admin) verebilir." };
  await getDb().update(schema.tenants).set({ status: "suspended", updatedAt: new Date() }).where(eq(schema.tenants.id, tid));
  await logAuditEvents(tid, [{ userId: uid, action: "account.delete-request", entity: "tenant", entityId: tid, meta: { note: "KVKK hesap silme talebi — hesap askıya alındı, kalıcı imha yönetim onayı bekliyor." } }]).catch(() => {});
  return { ok: true };
}

/** Son ticari ileti tercihi (sekme açılışında gösterilir). */
export async function getCommercialConsentAction(): Promise<boolean> {
  const { tid, uid } = await ctx();
  if (!tid || !uid) return false;
  const row = await getDb().query.consents.findFirst({
    where: and(eq(schema.consents.tenantId, tid), eq(schema.consents.userId, uid), eq(schema.consents.documentType, "commercial_message")),
    orderBy: desc(schema.consents.createdAt),
  });
  return !!row?.accepted;
}
