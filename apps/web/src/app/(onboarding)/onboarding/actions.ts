"use server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import {
  getDb, schema, getPackage, getTryRate, convertUsdToTry, priceForCycle,
  createPendingSubscription, createOrder, getOrder,
  upsertCompanyProfile, getCustomPricing, computeCustomMonthlyTry, customQtyToLimits, customSelectionToModules, createPackage,
  getPlatformSettings, getSubscriptionState, listActivePackages,
  type LimitKey, type ModuleKey,
} from "@velocity/db";
import { getProvider } from "@/lib/payments";
import { finalizeOrder } from "@/lib/payments/finalize";
import { postPaymentTarget } from "@/lib/subscription";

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
  // Gizli/özel/PASİF paket doğrudan URL/POST ile satın alınamaz (public akışta görünmez).
  if (pkg.isHidden || pkg.isCustom || !pkg.isActive) redirect("/onboarding/packages");

  const usd = priceForCycle(pkg, cycle).effectiveTotalUsd.toFixed(2);
  // Fiyatı 0 olan döngü (ör. admin yıllık fiyatı boş bıraktı) bedava aboneliğe dönüşmesin (L9).
  if (!(Number(usd) > 0)) redirect("/onboarding/packages");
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
  const { tenantId } = await currentCtx();
  const orderId = String(formData.get("orderId") ?? "");
  const subId = String(formData.get("subId") ?? "");
  const outcome = String(formData.get("outcome") ?? "failure");
  // Sipariş sahipliği: sandbox varsayılan sağlayıcıyken bilinen bir orderId ile BAŞKA tenant'ın (veya
  // kendi) aboneliği ödemesiz aktive edilemesin — sipariş oturumdaki tenant'a ait değilse reddet.
  const ord = orderId ? await getOrder(orderId) : undefined;
  if (!ord || !tenantId || ord.tenantId !== tenantId) redirect("/onboarding/packages");
  const provider = await getProvider();
  // Güvenlik: elle "başarılı" işaretleme YALNIZ sandbox'ta; gerçek sağlayıcılar sunucu bildirimiyle onaylanır.
  if (provider.kind !== "sandbox") redirect(`/onboarding/payment?order=${orderId}&sub=${subId}`);
  const result = await provider.verify({ outcome });
  await finalizeOrder(orderId, result); // aktivasyon VEYA yükseltme — sipariş amacına göre
  if (result.status === "success") redirect(await postPaymentTarget(tenantId));
  redirect(`/onboarding/payment?order=${orderId}&sub=${subId}&err=1`);
}

/** Mevcut (süresi dolan/dolmak üzere olan) paketi AYNI paketle yeniler: yeni dönem = ödeme anından itibaren. */
export async function startRenewalPayment(): Promise<void> {
  const { tenantId, userId } = await currentCtx();
  if (!tenantId) redirect("/login");
  const s = await getPlatformSettings();
  const state = await getSubscriptionState(tenantId, s.gracePeriodDays ?? 7);
  if (!state.sub) redirect("/onboarding/packages");
  const pkg = await getPackage(state.sub.packageId);
  if (!pkg) redirect("/onboarding/packages");
  const cycle = state.sub.billingCycle;
  const usd = priceForCycle(pkg, cycle).effectiveTotalUsd.toFixed(2);
  let rate = 0;
  try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  if (!rate) redirect(`/renew?err=fx`);
  const tryAmount = convertUsdToTry(Number(usd), rate).toFixed(2);
  const sub = await createPendingSubscription({
    tenantId, packageId: pkg.id, billingCycle: cycle,
    priceUsd: usd, priceTryLocked: tryAmount, fxRate: rate.toFixed(6), fxSource: "tcmb",
  }, getDb());
  const provider = await getProvider();
  const order = await createOrder({
    tenantId, userId, subscriptionId: sub.id, provider: provider.kind,
    amountUsd: usd, amountTry: tryAmount, fxRate: rate.toFixed(6),
  }, getDb());
  redirect(`/onboarding/payment?order=${order.id}&sub=${sub.id}`);
}

/** Üst pakete geçiş: kalan döneme ORANLI fiyat FARKI ödenir; başarılı ödemede paket anında değişir,
 *  dönem sonu AYNI kalır (finalizeOrder raw.type=upgrade'i işler). */
export async function startUpgradePayment(formData: FormData): Promise<void> {
  const { tenantId, userId } = await currentCtx();
  if (!tenantId) redirect("/login");
  const newPackageId = String(formData.get("packageId") ?? "");
  const s = await getPlatformSettings();
  const state = await getSubscriptionState(tenantId, s.gracePeriodDays ?? 7);
  if (!state.sub || state.state !== "active") redirect("/renew"); // süresi dolmuşsa önce yenilesin
  const cur = await getPackage(state.sub.packageId);
  const next = await getPackage(newPackageId);
  // Gizli/özel/PASİF paket yükseltme HEDEFİ olamaz (yükseltme listesinde de görünmez).
  if (!cur || !next || next.isCustom || next.isHidden || !next.isActive) redirect("/settings?tab=abonelik&err=pkg");
  const cycle = state.sub.billingCycle;
  const curUsd = priceForCycle(cur, cycle).effectiveTotalUsd;
  const nextUsd = priceForCycle(next, cycle).effectiveTotalUsd;
  const periodDays = cycle === "yearly" ? 365 : 30;
  const remaining = Math.min(Math.max(state.remainingDays, 0), periodDays);
  const diffUsd = Math.max(0, (nextUsd - curUsd) * (remaining / periodDays));
  if (!(diffUsd > 0)) redirect("/settings?tab=abonelik&err=diff");
  let rate = 0;
  try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  if (!rate) redirect(`/settings?tab=abonelik&err=fx`);
  const usd = diffUsd.toFixed(2);
  const tryAmount = convertUsdToTry(diffUsd, rate).toFixed(2);
  const provider = await getProvider();
  const order = await createOrder({
    tenantId, userId, subscriptionId: null, provider: provider.kind,
    amountUsd: usd, amountTry: tryAmount, fxRate: rate.toFixed(6),
    raw: { type: "upgrade", subscriptionId: state.sub.id, newPackageId, fromPackage: cur.name, toPackage: next.name },
  }, getDb());
  redirect(`/onboarding/payment?order=${order.id}&sub=upgrade`);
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
