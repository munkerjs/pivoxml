"use server";
import { redirect } from "next/navigation";
import { createSupplier, updateSupplier, countSuppliers, type CompanyTypeKind } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { limitBlock } from "@/lib/planLimits";

/** Kaydeder; başarıda /suppliers'a yönlendirir. Paket limiti dolarsa hata metniyle döner (yönlendirmez). */
export async function saveSupplier(formData: FormData): Promise<{ ok: false; error: string } | undefined> {
  const tenantId = await currentTenantId();
  if (!tenantId) redirect("/login");
  const id = String(formData.get("id") ?? "");
  const str = (k: string) => { const v = String(formData.get(k) ?? "").trim(); return v === "" ? null : v; };
  const num = (k: string) => { const v = String(formData.get(k) ?? "").trim(); return v === "" ? null : Number(v); };
  const data = {
    name: String(formData.get("name") ?? "").trim(),
    legalTitle: str("legalTitle"),
    ownerName: str("ownerName"),
    taxOffice: str("taxOffice"),
    taxNumber: str("taxNumber"),
    companyType: (String(formData.get("companyType") ?? "kurumsal") as CompanyTypeKind),
    website: str("website"),
    companyAddress: str("companyAddress"),
    returnWarehouseAddress: str("returnWarehouseAddress"),
    about: str("about"),
    phone1: str("phone1"),
    phone2: str("phone2"),
    email: str("email"),
    orderEmail: str("orderEmail"),
    techContactName: str("techContactName"),
    techContactEmail: str("techContactEmail"),
    techContactPhone: str("techContactPhone"),
    status: formData.get("status") === "on",
    xmlIntegrationActive: formData.get("xmlIntegrationActive") === "on",
    priority: num("priority") ?? 0,
    avgDeliveryDays: num("avgDeliveryDays"),
    employeeCount: num("employeeCount"),
  };
  if (id) await updateSupplier(tenantId, id, data);
  else {
    const lim = await limitBlock(tenantId, "maxSuppliers", () => countSuppliers(tenantId), "tedarikçi");
    if (lim) return { ok: false, error: lim };
    await createSupplier(tenantId, data);
  }
  redirect("/suppliers");
}
