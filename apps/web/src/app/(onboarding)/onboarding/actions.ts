"use server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import {
  getDb, schema, getPackage, getTryRate, convertUsdToTry, priceForCycle,
  createPendingSubscription, createOrder, updateOrderStatus, activateSubscription,
  upsertCompanyProfile,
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
