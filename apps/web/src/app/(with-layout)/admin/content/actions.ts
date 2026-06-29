"use server";
import { redirect } from "next/navigation";
import { upsertLegalDocument, type LegalDocType } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import { metaByDocType } from "@/lib/legal-docs";

export async function saveLegalDocument(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const docType = String(formData.get("docType") ?? "") as LegalDocType;
  if (!metaByDocType(docType)) throw new Error("INVALID_DOC_TYPE");
  await upsertLegalDocument({
    docType,
    title: String(formData.get("title") ?? "").trim(),
    version: String(formData.get("version") ?? "1.0").trim() || "1.0",
    bodyHtml: String(formData.get("bodyHtml") ?? ""),
    isPublished: formData.get("isPublished") === "on",
  });
  redirect("/admin/content");
}
