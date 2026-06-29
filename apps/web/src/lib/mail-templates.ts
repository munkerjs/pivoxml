export interface MailTemplateMeta {
  key: string;
  label: string;
  defaultSubject: string;
}

export const MAIL_TEMPLATES: MailTemplateMeta[] = [
  { key: "welcome", label: "Hoş Geldin", defaultSubject: "Velocity'ye hoş geldiniz" },
  { key: "account_confirmation", label: "Hesap Onayı", defaultSubject: "Hesabınızı onaylayın" },
  { key: "password_reset", label: "Şifre Sıfırlama", defaultSubject: "Şifre sıfırlama talebi" },
  { key: "payment_success", label: "Ödeme Başarılı", defaultSubject: "Ödemeniz alındı" },
  { key: "campaign", label: "Kampanya / Duyuru", defaultSubject: "Velocity'den haberler" },
];

export function mailMetaByKey(key: string): MailTemplateMeta | undefined {
  return MAIL_TEMPLATES.find((t) => t.key === key);
}
