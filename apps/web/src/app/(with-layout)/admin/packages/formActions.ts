"use server";
import { redirect } from "next/navigation";
import { createPackage, updatePackage, MODULES, LIMITS, type ModuleKey, type PackageLimits } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";

function slugify(s: string): string {
  return s.toLowerCase().replace(/ı/g, "i").replace(/[ğ]/g, "g").replace(/[ü]/g, "u")
    .replace(/[ş]/g, "s").replace(/[ö]/g, "o").replace(/[ç]/g, "c")
    .replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export async function savePackage(formData: FormData): Promise<{ ok: false; error: string } | void> {
  await requirePlatformAdmin();
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  // Bu sistemde ücretsiz paket yok: aylık VE yıllık fiyat > 0 zorunlu (yoksa yıllık döngü ₺0'a alınır, L9).
  if (!(Number(formData.get("priceMonthlyUsd")) > 0)) return { ok: false, error: "Aylık fiyat 0'dan büyük olmalı (ücretsiz paket yok)." };
  if (!(Number(formData.get("priceYearlyUsd")) > 0)) return { ok: false, error: "Yıllık fiyat 0'dan büyük olmalı (yıllık döngü bedava satın alınamamalı)." };
  const modules = MODULES.map((m) => m.key).filter((k) => formData.get(`mod_${k}`) === "on") as ModuleKey[];
  const limits: PackageLimits = {};
  for (const l of LIMITS) {
    const v = String(formData.get(`lim_${l.key}`) ?? "").trim();
    limits[l.key] = v === "" ? null : Number(v);
  }
  const dpm = String(formData.get("discountMonthlyPct") ?? "").trim();
  const dpy = String(formData.get("discountYearlyPct") ?? "").trim();
  const dstart = String(formData.get("discountStartsAt") ?? "").trim();
  const dend = String(formData.get("discountEndsAt") ?? "").trim();
  const data = {
    name,
    slug: slugify(name),
    description: String(formData.get("description") ?? "") || null,
    isActive: formData.get("isActive") === "on",
    isHidden: formData.get("isHidden") === "on",
    priceMonthlyUsd: String(formData.get("priceMonthlyUsd") ?? "0") || "0",
    priceYearlyUsd: String(formData.get("priceYearlyUsd") ?? "0") || "0",
    modules,
    limits,
    discountMonthlyPct: dpm === "" ? null : dpm,
    discountYearlyPct: dpy === "" ? null : dpy,
    discountStartsAt: dstart === "" ? null : new Date(dstart),
    discountEndsAt: dend === "" ? null : new Date(dend),
  };
  if (id) await updatePackage(id, data);
  else await createPackage(data);
  redirect("/admin/packages");
}
