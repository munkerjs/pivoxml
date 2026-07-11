"use server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import {
  getDb, schema, getPackage, getTryRate, convertUsdToTry, priceForCycle,
  createPendingSubscription, createOrder, updateOrderStatus, activateSubscription,
  upsertCompanyProfile, getCustomPricing, computeCustomMonthlyTry, customQtyToLimits, customSelectionToModules, createPackage,
  type LimitKey, type ModuleKey,
} from "@velocity/db";
import { getProvider } from "@/lib/payments";

interface Membership { tenantId: string; tenantSlug: string; role: string }

async function currentCtx() {
  const session = await auth();
  const m = ((session?.user as { memberships?: Membership[] } | undefined)?.memberships) ?? [];
  const userId = (session?.user as { id?: string } | undefined)?.id ?? "";
  return { tenantId: m[0]?.tenantId ?? "", userId };
}

export async function choosePackage(formData: FormData): Promise<void> {
  const packageId = String(formData.get("packageId") ?? "");
  const cycle = String(formData.get("cycle") ?? "monthly");
  redirect(`/onboarding/summary?pkg=${packageId}&cycle=${cycle}`);
}

/** Özel paket: müşteri seçimlerinden (birim fiyat kataloğuyla SUNUCUDA hesaplanan) paket üretir + ödemeye geçer.
 *  Fiyat kaynağı TL'dir; abonelik kaydı için TCMB kuru ile USD karşılığı da yazılır. */
export async function startCustomPayment(formData: FormData): Promise<void> {
  const { tenantId, userId } = await currentCtx();
  if (!tenantId) redirect("/login");
  const cfg = await getCustomPricing();
  if (!cfg.enabled) redirect("/onboarding/packages");
  const cycle = (String(formData.get("cycle") ?? "monthly")) as "monthly" | "yearly";
  let qty: Partial<Record<LimitKey, number>> = {};
  try { qty = JSON.parse(String(formData.get("qty") ?? "{}")) as Partial<Record<LimitKey, number>>; } catch { /* boş kalır → varsayılanlar */ }
  let mods: ModuleKey[] = [];
  try { const raw = JSON.parse(String(formData.get("mods") ?? "[]")); if (Array.isArray(raw)) mods = raw as ModuleKey[]; } catch { /* boş = yalnız çekirdek */ }

  // Fiyat HER ZAMAN sunucuda, kayıtlı birim fiyatlarla hesaplanır (istemci değerine güvenilmez).
  const { monthlyTry } = computeCustomMonthlyTry(cfg, qty, mods);
  const yearlyTry = monthlyTry * 12 * (1 - (cfg.yearlyDiscountPct || 0) / 100);
  const totalTry = cycle === "yearly" ? yearlyTry : monthlyTry;
  if (!(totalTry > 0)) redirect("/onboarding/packages");

  let rate = 0;
  try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  if (!rate) redirect(`/onboarding/packages?err=fx`);

  const limits = customQtyToLimits(cfg, qty);
  const pkg = await createPackage({
    name: "Özel Paket",
    slug: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    description: "Kendi Paketini Oluştur ile üretildi (birim fiyat bazlı).",
    isActive: true, isCustom: true, sortOrder: 999,
    priceMonthlyUsd: (monthlyTry / rate).toFixed(2),
    priceYearlyUsd: (yearlyTry / rate).toFixed(2),
    modules: customSelectionToModules(cfg, mods), // çekirdek + müşterinin seçtiği özellikler
    limits,
  }, getDb());

  const sub = await createPendingSubscription({
    tenantId, packageId: pkg.id, billingCycle: cycle,
    priceUsd: (totalTry / rate).toFixed(2), priceTryLocked: totalTry.toFixed(2), fxRate: rate.toFixed(6), fxSource: "tcmb",
  }, getDb());
  const provider = await getProvider();
  const order = await createOrder({
    tenantId, userId, subscriptionId: sub.id, provider: provider.kind,
    amountUsd: (totalTry / rate).toFixed(2), amountTry: totalTry.toFixed(2), fxRate: rate.toFixed(6),
  }, getDb());
  redirect(`/onboarding/payment?order=${order.id}&sub=${sub.id}`);
}

export async function startPayment(formData: FormData): Promise<void> {
  const { tenantId, userId } = await currentCtx();
  if (!tenantId) redirect("/login");
  const packageId = String(formData.get("packageId") ?? "");
  const cycle = (String(formData.get("cycle") ?? "monthly")) as "monthly" | "yearly";
  const pkg = await getPackage(packageId);
  if (!pkg) redirect("/onboarding/packages");

  const usd = priceForCycle(pkg, cycle).effectiveTotalUsd.toFixed(2);
  let rate = 0;
  try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  if (!rate) redirect(`/onboarding/summary?pkg=${packageId}&cycle=${cycle}&err=fx`);
  const tryAmount = convertUsdToTry(Number(usd), rate).toFixed(2);

  const sub = await createPendingSubscription({
    tenantId, packageId, billingCycle: cycle,
    priceUsd: usd, priceTryLocked: tryAmount, fxRate: rate.toFixed(6), fxSource: "tcmb",
  }, getDb());
  const provider = await getProvider();
  const order = await createOrder({
    tenantId, userId, subscriptionId: sub.id, provider: provider.kind,
    amountUsd: usd, amountTry: tryAmount, fxRate: rate.toFixed(6),
  }, getDb());
  redirect(`/onboarding/payment?order=${order.id}&sub=${sub.id}`);
}

export async function completePayment(formData: FormData): Promise<void> {
  const orderId = String(formData.get("orderId") ?? "");
  const subId = String(formData.get("subId") ?? "");
  const outcome = String(formData.get("outcome") ?? "failure");
  const provider = await getProvider();
  // Güvenlik: elle "başarılı" işaretleme YALNIZ sandbox'ta; gerçek sağlayıcılar sunucu bildirimiyle onaylanır.
  if (provider.kind !== "sandbox") redirect(`/onboarding/payment?order=${orderId}&sub=${subId}`);
  const result = await provider.verify({ outcome });
  if (result.status === "success") {
    await updateOrderStatus(orderId, { status: "success", providerRef: result.providerRef }, getDb());
    await activateSubscription(subId, getDb());
    redirect("/onboarding/company");
  }
  await updateOrderStatus(orderId, { status: "failed", errorCode: result.errorCode, errorMessage: result.errorMessage }, getDb());
  redirect(`/onboarding/payment?order=${orderId}&sub=${subId}&err=1`);
}

export async function saveCompany(formData: FormData): Promise<void> {
  const { tenantId } = await currentCtx();
  if (!tenantId) redirect("/login");
  await upsertCompanyProfile({
    tenantId,
    legalName: String(formData.get("legalName") ?? "").trim(),
    taxOffice: String(formData.get("taxOffice") ?? "").trim(),
    taxNumber: String(formData.get("taxNumber") ?? "").trim(),
    website: String(formData.get("website") ?? "") || null,
    billingAddress: String(formData.get("billingAddress") ?? "").trim(),
    city: String(formData.get("city") ?? "").trim(),
    district: String(formData.get("district") ?? "") || null,
    postalCode: String(formData.get("postalCode") ?? "") || null,
    phone: String(formData.get("phone") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim(),
  }, getDb());
  await getDb().update(schema.tenants).set({ status: "active", updatedAt: new Date() }).where(eq(schema.tenants.id, tenantId));
  redirect("/dashboard");
}
