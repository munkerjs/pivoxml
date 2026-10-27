// AI ile UZUN + ÖZGÜN yasal/kurumsal sayfa üretici (Google, özgün+detaylı yasal sayfa ister; kısa şablon yetmez).
// Tenant'ın kendi AI yapılandırmasını kullanır (getActiveAiConfigForTenant → generateText → extractJson) —
// storeBuilder.ts ile AYNI desen. Bu modül SAF (çağıran actions.ts "use server" içinden çağırır).
//
// Çıktı: { slug: htmlContent }. Her sayfa 400-900 kelime, YALNIZ h2/h3/p/ul/li/strong/em/a etiketleri.
// AI başarısızsa (config yok / hata / boş) null döner → çağıran buildCorporatePages statik şablona düşer.
//
// DİL KURALI:
//  • Dile duyarlı (seçilen dil): hakkimizda, iletisim, odeme-ve-teslimat.
//  • TR-sabit (Türk mevzuatı — dil ne olursa olsun TÜRKÇE): mesafeli-satis-sozlesmesi, on-bilgilendirme,
//    gizlilik-politikasi (KVKK), iade-ve-iptal-kosullari, cerez-politikasi.
import { getActiveAiConfigForTenant, type ActiveAiConfig } from "@velocity/db";
import { generateText, extractJson } from "./generate";
import type { StoreFacts } from "@/lib/storefront/merchantFacts";

export interface LegalContentCompany {
  legalName?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  mersis?: string;
}

export interface LegalContentInput {
  storeName: string;
  storeUrl: string;
  niche?: string;
  company: LegalContentCompany;
  /** Gerçek kargo/iade ayarları — AI metinleri bunlarla çelişemez (Merchant yanlış beyan). */
  facts?: StoreFacts;
}

/** WP locale → prompt'ta kullanılacak dil adı (Türkçe açıklamalı). Bilinmeyen locale → İngilizce. */
const LANG_NAME: Record<string, string> = {
  tr_TR: "Türkçe",
  en_US: "İngilizce (English)",
  de_DE: "Almanca (Deutsch)",
  fr_FR: "Fransızca (Français)",
  ar: "Arapça (العربية)",
  ru_RU: "Rusça (Русский)",
};
function langName(locale: string): string {
  return LANG_NAME[locale] ?? "İngilizce (English)";
}

const GROUP_A_SLUGS = ["hakkimizda", "iletisim", "odeme-ve-teslimat"] as const; // dile duyarlı
const GROUP_B1_SLUGS = ["mesafeli-satis-sozlesmesi", "on-bilgilendirme", "gizlilik-politikasi"] as const; // TR-sabit
const GROUP_B2_SLUGS = ["iade-ve-iptal-kosullari", "cerez-politikasi"] as const; // TR-sabit

/* -------------------------------------------------------------------- HTML güvenliği */

// Çıktı post_content'e gider → yalnız bu etiketlere izin ver (script/iframe/stil/onclick engellenir).
const ALLOWED_TAGS = new Set(["h2", "h3", "p", "ul", "li", "strong", "em", "a"]);

/** <a href> için güvenli şema (http/https/mailto/tel/göreli) + kaçış; aksi halde href düşer. */
function safeHref(attrs: string): string {
  const m = attrs.match(/href\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i);
  const raw = (m?.[2] ?? m?.[3] ?? m?.[4] ?? "").trim();
  if (!raw || /^javascript:/i.test(raw) || /^data:/i.test(raw)) return "";
  if (!/^(https?:\/\/|mailto:|tel:|\/|#)/i.test(raw)) return "";
  return raw.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Basit allowlist temizliği: tehlikeli blokları at, izinsiz etiketleri sıyır (iç metni koru), <a>'da yalnız href bırak. */
function sanitizeHtml(html: string): string {
  let s = String(html ?? "");
  // Tehlikeli blokları içeriğiyle birlikte kaldır.
  s = s.replace(/<(script|style|iframe|object|embed|noscript|template|svg)[\s\S]*?<\/\1\s*>/gi, "");
  // HTML yorumları.
  s = s.replace(/<!--[\s\S]*?-->/g, "");
  // Kod bloğu artıkları (model bazen ```html sarar).
  s = s.replace(/```[a-z]*\n?/gi, "");
  // Tüm etiketleri işle: izinli değilse sıyır, izinliyse attribute'ları at (a hariç href).
  s = s.replace(/<\/?([a-zA-Z0-9]+)((?:[^>"']|"[^"]*"|'[^']*')*)>/g, (m, rawName: string, attrs: string) => {
    const name = String(rawName).toLowerCase();
    if (!ALLOWED_TAGS.has(name)) return "";
    if (m.startsWith("</")) return `</${name}>`;
    if (name === "a") {
      const href = safeHref(attrs);
      return href ? `<a href="${href}">` : "<a>";
    }
    return `<${name}>`;
  });
  return s.trim();
}

/* -------------------------------------------------------------------- prompt yapımı */

const SYSTEM = `Sen kıdemli bir Türk e-ticaret içerik ve tüketici-hukuku editörüsün. Belirli bir online mağaza için
UZUN, ÖZGÜN ve DETAYLI kurumsal + yasal sayfa metinleri üretirsin.

ÇIKTI KURALLARI:
- YALNIZCA geçerli JSON döndür. Açıklama, markdown, kod bloğu (\`\`\`) YOK.
- JSON anahtarları verilen slug'lardır; değerleri HTML metinlerdir.
- HTML'de SADECE şu etiketleri kullan: <h2>, <h3>, <p>, <ul>, <li>, <strong>, <em>, <a>. Başka etiket YOK.
- <script>, <iframe>, <style>, satır-içi stil, onclick, görsel KESİNLİKLE YASAK.
- Her sayfa 450-650 kelime (JSON bütünlüğü için ÜST SINIRI AŞMA); gerçek, anlamlı alt başlıklarla (<h2>/<h3>) yapılandır; <p> ve <ul>/<li> kullan.
- Mağaza adını, nişini ve iletişim bilgilerini metne DOĞAL biçimde ör → özgün, mağazaya özel içerik.
- Sayfanın kendi ANA BAŞLIĞINI içerikte TEKRARLAMA (başlık ayrıca basılır); doğrudan giriş paragrafı/alt başlıkla başla.
- UYDURMA kanun MADDE numarası, ceza tutarı veya oran verme. Genel ama DOĞRU hukuki çerçeveyi kullan.`;

function companyFacts(input: LegalContentInput): string {
  const c = input.company;
  const rows: string[] = [
    `- Mağaza adı: ${input.storeName}`,
    `- Web sitesi: ${input.storeUrl}`,
  ];
  if (input.niche) rows.push(`- Niş / sektör: ${input.niche}`);
  if (c.legalName) rows.push(`- Satıcı ünvanı: ${c.legalName}`);
  if (c.email) rows.push(`- E-posta: ${c.email}`);
  if (c.phone) rows.push(`- Telefon: ${c.phone}`);
  if (c.address) rows.push(`- Adres: ${c.address}${c.city ? " / " + c.city : ""}`);
  if (c.mersis) rows.push(`- MERSİS No: ${c.mersis}`);
  const f = input.facts;
  if (f) {
    rows.push(`- Kargoya verilme süresi: ${f.handlingDays === 0 ? "aynı iş günü" : `en geç ${f.handlingDays} iş günü`}; kargo taşıma süresi: genellikle ${f.transitDays} iş günü`);
    rows.push(`- Kargo ücreti: ${f.flat ? `${f.flat} ₺` : "sepette gösterilir"}${f.free ? `; ${f.free} ₺ ve üzeri ücretsiz` : ""}`);
    rows.push(`- İade/cayma süresi: teslimattan itibaren ${f.returnDays} gün; iade kargo bedeli: ${f.returnPayer === "seller" ? "anlaşmalı kargo ile satıcı öder" : "alıcı öder (ayıplı/hatalı üründe satıcı)"}; iade için ek ücret YOK; bedel iadesi en geç 14 gün`);
  }
  return rows.join("\n");
}

// TR-sabit sayfaların ortak ön açıklaması (dil ne olursa olsun TÜRKÇE + Türk mevzuatı).
const TR_LAW_PREAMBLE = `Bu sayfalar Türkiye'den satış yapan bir mağaza içindir ve TÜRK MEVZUATINA dayanır.
DİL AYARI NE OLURSA OLSUN bu sayfaları TÜRKÇE yaz ve Türk hukuku çerçevesine — 6502 sayılı Tüketicinin Korunması
Hakkında Kanun, Mesafeli Sözleşmeler Yönetmeliği, 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) — atıf yap.
Madde numarası, ceza tutarı veya oran UYDURMA; 14 gün cayma hakkı gibi yerleşik ve doğru çerçeveyi kullan.`;

function promptGroupA(input: LegalContentInput, lang: string): string {
  return [
    "Mağaza bilgileri:",
    companyFacts(input),
    "",
    `Aşağıdaki 3 sayfayı ${langName(lang)} DİLİNDE yaz — TÜM başlıklar ve metin bu dilde olacak:`,
    `- "hakkimizda": "${input.niche || "e-ticaret"}" alanında ne sattığımız, nasıl çalıştığımız (sipariş, hazırlık, kargo, iade süreci), müşteriye yaklaşım ve iletişim. YALNIZ yukarıdaki gerçek bilgileri kullan: kuruluş yılı, deneyim yılı, müşteri sayısı, ödül, sertifika, depo/stok sahipliği, ekip büyüklüğü, "en ucuz", "orijinal", "%100", "garanti", "7/24" UYDURMA (Google Merchant yanlış beyan ihlali).`,
    `- "iletisim": Müşterilerin ulaşabileceği kanallar (e-posta/telefon/adres — gerçek bilgileri metne yerleştir), destek yaklaşımı ve yanıt süresi beklentisi, geri bildirim daveti.`,
    `- "odeme-ve-teslimat": Kabul edilen ödeme yöntemleri ve ödeme güvenliği (SSL), sipariş takibi. Kargo süresi/ücreti için YALNIZ yukarıdaki gerçek değerleri kullan; başka süre, oran veya tutar UYDURMA.`,
    "",
    'Şu JSON şemasını doldur (değerler HTML string):',
    '{"hakkimizda":"<p>...</p>","iletisim":"<p>...</p>","odeme-ve-teslimat":"<p>...</p>"}',
  ].join("\n");
}

function promptGroupB1(input: LegalContentInput): string {
  return [
    "Mağaza bilgileri:",
    companyFacts(input),
    "",
    TR_LAW_PREAMBLE,
    "",
    "Aşağıdaki 3 sayfayı yaz:",
    '- "mesafeli-satis-sozlesmesi": Taraflar (satıcı bilgileri gömülü), sözleşmenin konusu, ürün ve ödeme bilgileri, genel hükümler, cayma hakkı (yukarıdaki iade süresi ve iade kargo bedeli kuralıyla AYNEN), cayma hakkının kullanılamayacağı ürünler, uyuşmazlıkların çözümü (Tüketici Hakem Heyeti / Tüketici Mahkemesi).',
    '- "on-bilgilendirme": Satıcı bilgileri, ürünün temel nitelikleri ve tüm vergiler dahil fiyat, ödeme-teslimat, cayma hakkı ve kullanım şekli, şikâyet/itiraz başvuru yolları.',
    '- "gizlilik-politikasi": KVKK aydınlatma metni — veri sorumlusu (ünvan gömülü), işlenen kişisel veri kategorileri, işleme amaçları ve hukuki sebep çerçevesi, saklama ve aktarım ilkeleri, ilgili kişinin hakları (KVKK m.11), başvuru kanalı (e-posta), çerez kullanımına atıf.',
    "",
    'Şu JSON şemasını doldur (değerler HTML string):',
    '{"mesafeli-satis-sozlesmesi":"<p>...</p>","on-bilgilendirme":"<p>...</p>","gizlilik-politikasi":"<p>...</p>"}',
  ].join("\n");
}

function promptGroupB2(input: LegalContentInput): string {
  return [
    "Mağaza bilgileri:",
    companyFacts(input),
    "",
    TR_LAW_PREAMBLE,
    "",
    "Aşağıdaki 2 sayfayı yaz:",
    '- "iade-ve-iptal-kosullari": (Bu sayfa kullanılmaz; kısa tut) Sipariş iptali, cayma/iade (yukarıdaki süre), iade şartları (kullanılmamış + yeniden satılabilir + faturalı), iade süreci adımları, bedel iadesi süresi, iade alınamayan ürünler (hijyenik/kişiye özel/hızlı bozulan).',
    '- "cerez-politikasi": Çerez nedir, kullanılan çerez türleri (zorunlu/performans/pazarlama) ve amaçları, çerez yönetimi ve tarayıcı ayarları, rıza yaklaşımı.',
    "",
    'Şu JSON şemasını doldur (değerler HTML string):',
    '{"iade-ve-iptal-kosullari":"<p>...</p>","cerez-politikasi":"<p>...</p>"}',
  ].join("\n");
}

/* -------------------------------------------------------------------- üretim */

/** Tek bir grup için AI çağrısı → { slug: temizHtml }. Hata/eksik → o slug atlanır (boş {} dönebilir). */
async function runGroup(cfg: ActiveAiConfig, slugs: readonly string[], user: string, maxTokens: number): Promise<Record<string, string>> {
  try {
    const raw = await generateText(cfg, SYSTEM, user, maxTokens, { feature: "legal-pages" });
    const parsed = extractJson<Record<string, unknown>>(raw);
    const out: Record<string, string> = {};
    for (const slug of slugs) {
      const html = sanitizeHtml(typeof parsed?.[slug] === "string" ? (parsed[slug] as string) : "");
      // Anlamsız/çok kısa çıktıyı ele → çağıran o sayfada statik şablona düşer.
      if (html.length >= 80) out[slug] = html;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Yasal + kurumsal sayfalar için AI içerik üretir. Sonuç { slug: html } — çağıran (actions.ts)
 * bunu buildCorporatePages'e `aiContent` olarak geçer; olmayan sayfalar statik şablona düşer.
 *
 * @param language WP locale (ör. tr_TR/en_US). Dile duyarlı sayfalar bu dilde; TR-sabit yasal sayfalar TÜRKÇE.
 * @returns Record<slug, html> (en az bir sayfa üretilebildiyse) veya AI yoksa/tamamen başarısızsa null.
 */
export async function generateLegalPages(
  tenantId: string,
  input: LegalContentInput,
  language = "tr_TR",
): Promise<Record<string, string> | null> {
  const cfg = await getActiveAiConfigForTenant(tenantId);
  if (!cfg) return null;

  // Üç paralel çağrı: her biri ≤3 sayfa → token bütçesi güvenli, 400-900 kelime zenginliği korunur.
  const groups = await Promise.all([
    runGroup(cfg, GROUP_A_SLUGS, promptGroupA(input, language), 8000),
    runGroup(cfg, GROUP_B1_SLUGS, promptGroupB1(input), 8000),
    runGroup(cfg, GROUP_B2_SLUGS, promptGroupB2(input), 6000),
  ]);

  const merged: Record<string, string> = Object.assign({}, ...groups);
  return Object.keys(merged).length ? merged : null;
}
