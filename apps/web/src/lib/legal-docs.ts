import type { LegalDocType } from "@velocity/db";

export interface LegalDocMeta {
  docType: LegalDocType;
  label: string;
  slug: string; // public route
}

export const LEGAL_DOCS: LegalDocMeta[] = [
  { docType: "kvkk", label: "KVKK Aydınlatma Metni", slug: "kvkk" },
  { docType: "privacy", label: "Gizlilik Politikası", slug: "gizlilik" },
  { docType: "membership_agreement", label: "Üyelik Sözleşmesi", slug: "uyelik-sozlesmesi" },
  { docType: "commercial_message", label: "Ticari İleti Onayı", slug: "ticari-ileti" },
];

export function metaByDocType(docType: string): LegalDocMeta | undefined {
  return LEGAL_DOCS.find((d) => d.docType === docType);
}
