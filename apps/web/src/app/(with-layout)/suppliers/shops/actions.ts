"use server";
// Tenant tarafı: dükkân (tedarikçi portalı) yönetimi — üyelik + limit kapılı.
import { currentTenantId } from "@/lib/tenant";
import {
  listShops, createShop, updateShop, resetShopPassword, countShops,
  tenantHasModule, getTenantLimit, type ShopRow, type ShopInput,
} from "@velocity/db";
import { hashPassword } from "@velocity/auth";

async function tid() { return currentTenantId(); }

/** Basit, okunur rastgele parola (dükkâna tek sefer gösterilir). */
function genPassword(): string {
  const a = "abcdefghijkmnpqrstuvwxyz", A = "ABCDEFGHJKLMNPQRSTUVWXYZ", n = "23456789";
  const pick = (s: string, k: number) => Array.from({ length: k }, () => s[Math.floor(Math.random() * s.length)]).join("");
  return `${pick(A, 1)}${pick(a, 5)}${pick(n, 3)}`;
}

export async function portalStatusAction(): Promise<{ enabled: boolean; count: number; limit: number | null }> {
  const t = await tid();
  if (!t) return { enabled: false, count: 0, limit: 0 };
  const [enabled, count, limit] = await Promise.all([
    tenantHasModule(t, "supplier_portal"), countShops(t), getTenantLimit(t, "maxSupplierShops"),
  ]);
  return { enabled, count, limit };
}

export async function listShopsAction(): Promise<ShopRow[]> {
  const t = await tid();
  if (!t) return [];
  return listShops(t);
}

export async function createShopAction(
  input: ShopInput,
  login: { email: string; password?: string },
): Promise<{ ok: boolean; error?: string; loginEmail?: string; password?: string; link?: string }> {
  const t = await tid();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  if (!(await tenantHasModule(t, "supplier_portal"))) return { ok: false, error: "Tedarikçi Portalı paketinizde bulunmuyor." };
  const limit = await getTenantLimit(t, "maxSupplierShops");
  const count = await countShops(t);
  if (limit != null && count >= limit) return { ok: false, error: `Dükkân limitiniz dolu (${limit}).` };
  if (!input.name?.trim()) return { ok: false, error: "Dükkân adı gerekli." };
  const email = (login.email ?? "").trim().toLowerCase();
  if (!email) return { ok: false, error: "Giriş e-postası gerekli." };
  const password = (login.password ?? "").trim() || genPassword();
  try {
    const hash = await hashPassword(password);
    await createShop(t, input, { email, passwordHash: hash });
    return { ok: true, loginEmail: email, password, link: "/portal" };
  } catch (e) {
    const msg = (e as Error).message === "EMAIL_TAKEN" ? "Bu e-posta zaten kullanımda." : (e as Error).message;
    return { ok: false, error: msg };
  }
}

export async function updateShopAction(
  supplierId: string,
  patch: Partial<{ productLimit: number; fulfillmentMode: "pickup" | "dropship"; safetyBuffer: number; status: "active" | "suspended"; address: string | null }>,
): Promise<{ ok: boolean; error?: string }> {
  const t = await tid();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  try { await updateShop(t, supplierId, patch); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function resetShopPasswordAction(supplierId: string): Promise<{ ok: boolean; password?: string; error?: string }> {
  const t = await tid();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  const password = genPassword();
  try {
    const hash = await hashPassword(password);
    await resetShopPassword(t, supplierId, hash);
    return { ok: true, password };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
