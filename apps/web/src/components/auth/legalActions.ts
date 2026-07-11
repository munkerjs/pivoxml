"use server";
// Yayınlanmış yasal metni popup için getirir (public — oturum gerekmez).
import { getPublishedLegalDocument, type LegalDocType } from "@velocity/db";

export type LegalDocKey = "kvkk" | "privacy" | "commercial_message" | "membership_agreement";

const FALLBACK_TITLE: Record<LegalDocKey, string> = {
  kvkk: "KVKK Aydınlatma Metni",
  privacy: "Gizlilik Politikası",
  commercial_message: "Ticari İleti Onayı",
  membership_agreement: "Üyelik Sözleşmesi",
};

export async function fetchLegalDoc(doc: LegalDocKey): Promise<{ title: string; bodyHtml: string }> {
  const row = await getPublishedLegalDocument(doc as LegalDocType);
  return {
    title: row?.title ?? FALLBACK_TITLE[doc],
    bodyHtml: row?.bodyHtml ?? "<p>Bu metin henüz yayınlanmadı.</p>",
  };
}
