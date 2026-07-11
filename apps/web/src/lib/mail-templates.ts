// Sistem mail şablonları kataloğu: her şablonun varsayılan konusu, HTML gövdesi ve
// {{degisken}} listesi. Admin > Mail Şablonları'nda HTML olarak düzenlenir; düzenlenmemişse
// buradaki varsayılan gövde kullanılır. Gönderim: lib/mail-send.ts → sendTemplateMail.
export interface MailTemplateMeta {
  key: string;
  label: string;
  defaultSubject: string;
  /** Şablonda kullanılabilir değişkenler ({{ad}} biçiminde) + açıklamaları. */
  vars: { name: string; desc: string }[];
  defaultHtml: string;
}

const BTN = (href: string, label: string) =>
  `<p style="margin:24px 0"><a href="${href}" style="background:#4f46e5;color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600">${label}</a></p>`;

export const MAIL_TEMPLATES: MailTemplateMeta[] = [
  {
    key: "welcome",
    label: "Hoş Geldin",
    defaultSubject: "{{siteAdi}}'ya hoş geldiniz 🎉",
    vars: [
      { name: "ad", desc: "Üyenin adı soyadı" },
      { name: "sirket", desc: "Şirket adı" },
      { name: "siteAdi", desc: "Platform adı" },
      { name: "panelLink", desc: "Panel giriş bağlantısı" },
    ],
    defaultHtml: `<h2>Merhaba {{ad}},</h2>
<p><strong>{{sirket}}</strong> hesabınız oluşturuldu. {{siteAdi}} ile tedarikçi feed'lerinizi bağlayıp ürünlerinizi sitenize ve pazaryerlerine dakikalar içinde açabilirsiniz.</p>
<p>İlk adımlar:</p>
<ol><li>Tedarikçi XML'inizi bağlayın</li><li>Kâr marjınızı belirleyin</li><li>Ürünleri tek tıkla yayınlayın</li></ol>
${BTN("{{panelLink}}", "Panele Git")}
<p>Sorunuz olursa bu e-postayı yanıtlamanız yeterli.</p>`,
  },
  {
    key: "account_confirmation",
    label: "Hesap Onayı",
    defaultSubject: "Hesabınızı onaylayın",
    vars: [
      { name: "ad", desc: "Üyenin adı soyadı" },
      { name: "onayLink", desc: "E-posta doğrulama bağlantısı" },
      { name: "siteAdi", desc: "Platform adı" },
    ],
    defaultHtml: `<h2>Merhaba {{ad}},</h2>
<p>{{siteAdi}} hesabınızı etkinleştirmek için e-posta adresinizi doğrulayın:</p>
${BTN("{{onayLink}}", "E-postamı Doğrula")}
<p style="color:#6b7280;font-size:13px">Bu talebi siz yapmadıysanız bu e-postayı yok sayabilirsiniz.</p>`,
  },
  {
    key: "password_reset",
    label: "Şifre Sıfırlama",
    defaultSubject: "Şifre sıfırlama talebi",
    vars: [
      { name: "ad", desc: "Üyenin adı soyadı" },
      { name: "sifirlamaLink", desc: "Şifre sıfırlama bağlantısı" },
      { name: "siteAdi", desc: "Platform adı" },
    ],
    defaultHtml: `<h2>Merhaba {{ad}},</h2>
<p>{{siteAdi}} hesabınız için şifre sıfırlama talebi aldık. Yeni şifre belirlemek için:</p>
${BTN("{{sifirlamaLink}}", "Şifremi Sıfırla")}
<p style="color:#6b7280;font-size:13px">Bağlantı 1 saat geçerlidir. Talebi siz yapmadıysanız bu e-postayı yok sayın.</p>`,
  },
  {
    key: "payment_success",
    label: "Ödeme Başarılı",
    defaultSubject: "Ödemeniz alındı — teşekkürler",
    vars: [
      { name: "ad", desc: "Üyenin adı soyadı" },
      { name: "paket", desc: "Satın alınan paket adı" },
      { name: "tutar", desc: "Ödenen tutar (TL)" },
      { name: "donemSonu", desc: "Yeni dönem bitiş tarihi" },
      { name: "siteAdi", desc: "Platform adı" },
      { name: "panelLink", desc: "Panel bağlantısı" },
    ],
    defaultHtml: `<h2>Merhaba {{ad}},</h2>
<p>Ödemeniz başarıyla alındı. Aboneliğinizin özeti:</p>
<table style="border-collapse:collapse;width:100%;max-width:420px">
  <tr><td style="padding:8px 0;color:#6b7280">Paket</td><td style="padding:8px 0;font-weight:600">{{paket}}</td></tr>
  <tr><td style="padding:8px 0;color:#6b7280">Tutar</td><td style="padding:8px 0;font-weight:600">{{tutar}} TL</td></tr>
  <tr><td style="padding:8px 0;color:#6b7280">Dönem sonu</td><td style="padding:8px 0;font-weight:600">{{donemSonu}}</td></tr>
</table>
${BTN("{{panelLink}}", "Panele Git")}`,
  },
  {
    key: "payment_failed",
    label: "Ödeme Başarısız",
    defaultSubject: "Ödemeniz tamamlanamadı",
    vars: [
      { name: "ad", desc: "Üyenin adı soyadı" },
      { name: "hata", desc: "Ödeme sağlayıcısının hata mesajı" },
      { name: "odemeLink", desc: "Ödemeyi tekrar deneme bağlantısı" },
      { name: "siteAdi", desc: "Platform adı" },
    ],
    defaultHtml: `<h2>Merhaba {{ad}},</h2>
<p>Son ödeme denemeniz tamamlanamadı: <em>{{hata}}</em></p>
<p>Kart bilgilerinizi kontrol edip tekrar deneyebilirsiniz:</p>
${BTN("{{odemeLink}}", "Ödemeyi Tekrar Dene")}`,
  },
  {
    key: "renewal_reminder",
    label: "Yenileme Hatırlatması",
    defaultSubject: "Paketinizin bitmesine {{kalanGun}} gün kaldı",
    vars: [
      { name: "ad", desc: "Üyenin adı soyadı" },
      { name: "paket", desc: "Mevcut paket adı" },
      { name: "kalanGun", desc: "Dönem sonuna kalan gün" },
      { name: "donemSonu", desc: "Dönem bitiş tarihi" },
      { name: "yenilemeLink", desc: "Yenileme bağlantısı" },
      { name: "siteAdi", desc: "Platform adı" },
    ],
    defaultHtml: `<h2>Merhaba {{ad}},</h2>
<p><strong>{{paket}}</strong> paketinizin süresi {{donemSonu}} tarihinde doluyor ({{kalanGun}} gün kaldı).</p>
<p>Satışlarınızın kesintiye uğramaması için paketinizi şimdiden yenileyebilirsiniz:</p>
${BTN("{{yenilemeLink}}", "Paketi Yenile")}`,
  },
  {
    key: "subscription_expired",
    label: "Paket Süresi Doldu",
    defaultSubject: "Paketinizin süresi doldu — panel erişiminiz kısıtlanacak",
    vars: [
      { name: "ad", desc: "Üyenin adı soyadı" },
      { name: "paket", desc: "Paket adı" },
      { name: "ekSure", desc: "Panelin açık kalacağı ek gün sayısı" },
      { name: "yenilemeLink", desc: "Yenileme bağlantısı" },
      { name: "siteAdi", desc: "Platform adı" },
    ],
    defaultHtml: `<h2>Merhaba {{ad}},</h2>
<p><strong>{{paket}}</strong> paketinizin süresi doldu. Paneliniz <strong>{{ekSure}} gün</strong> daha açık kalacak; ardından yalnızca ödeme ekranına erişebilirsiniz.</p>
<p>Feed senkronlarınızın ve yayınlarınızın durmaması için hemen yenileyin:</p>
${BTN("{{yenilemeLink}}", "Paketi Yenile")}`,
  },
  {
    key: "campaign",
    label: "Kampanya / Duyuru",
    defaultSubject: "{{siteAdi}}'dan haberler",
    vars: [
      { name: "ad", desc: "Üyenin adı soyadı" },
      { name: "siteAdi", desc: "Platform adı" },
    ],
    defaultHtml: `<h2>Merhaba {{ad}},</h2>
<p>Bu alana kampanya/duyuru içeriğinizi yazın.</p>`,
  },
];

export function mailMetaByKey(key: string): MailTemplateMeta | undefined {
  return MAIL_TEMPLATES.find((t) => t.key === key);
}

/** {{degisken}} yer tutucularını doldurur; tanımsız değişken olduğu gibi bırakılır (kaybolmaz). */
export function renderMailVars(text: string, vars: Record<string, string | number | null | undefined>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (m, name: string) => {
    const v = vars[name];
    return v == null ? m : String(v);
  });
}

/** Marka çerçevesi: içerik ortak bir dış şablona sarılır (site adı başlık + alt bilgi). */
export function wrapMailLayout(bodyHtml: string, siteName: string): string {
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f4f4f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f7;padding:32px 12px">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden">
      <tr><td style="background:#111827;padding:18px 28px;color:#ffffff;font-size:18px;font-weight:700">${siteName}</td></tr>
      <tr><td style="padding:28px;color:#111827;font-size:15px;line-height:1.6">${bodyHtml}</td></tr>
      <tr><td style="padding:18px 28px;border-top:1px solid #e5e7eb;color:#9ca3af;font-size:12px">Bu e-posta ${siteName} tarafından gönderilmiştir.</td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;
}
