"use server";
import { redirect } from "next/navigation";
import { createSupplier, updateSupplier, type CompanyTypeKind } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function saveSupplier(formData: FormData): Promise<void> {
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
    techContactName: str("techContactName"),
    techContactEmail: str("techContactEmail"),
    techContactPhone: str("techContactPhone"),
    status: formData.get("status") === "on",
    xmlIntegrationActive: formData.get("xmlIntegrationActive") === "on",
    priority: num("priority") ?? 0,
    defaultProfitMargin: str("defaultProfitMargin"),
    avgDeliveryDays: num("avgDeliveryDays"),
    employeeCount: num("employeeCount"),
  };
  if (id) await updateSupplier(tenantId, id, data);
  else await createSupplier(tenantId, data);
  redirect("/suppliers");
}
