// Mağaza kurucu — Google Merchant "Yanlış beyan" uyumu (saf). Sitede görünen her vaat (kargo, hazırlık süresi, iade)
// SATICININ GİRDİĞİ gerçek ayarlardan üretilir; AI/hazır kalıp doğrulanamayan iddia ("aynı gün kargo", "en ucuz",
// "orijinal", "binlerce müşteri"…) uyduramaz. Kurulum öncesi kontrol listesi de burada (merchantChecklist).
import type { StoreBlueprint, StoreUsp } from "./types";

export interface StoreFacts {
  free: string;            // ücretsiz kargo eşiği (₺, boş = yok)
  flat: string;            // sabit kargo (₺, boş = yok)
  handlingDays: number;    // siparişin kargoya verilme süresi (iş günü, en geç)
  transitDays: string;     // kargo taşıma süresi metni (ör. "1-3")
  returnDays: number;      // iade/cayma süresi (gün, teslimattan itibaren; TR'de en az 14)
  returnPayer: "seller" | "buyer";
}

const money = (v: string) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? String(Math.round(n * 100) / 100).replace(".", ",") : "";
};

export function storeFacts(bp: StoreBlueprint): StoreFacts {
  const wc = bp.wc;
  const h = Number(wc?.handlingDays);
  const r = Number(wc?.returnDays);
  return {
    free: money(wc?.freeShippingMin ?? ""),
    flat: money(wc?.flatShipping ?? ""),
    handlingDays: Number.isFinite(h) && h >= 0 && h <= 30 ? Math.round(h) : 2,
    transitDays: /^\d{1,2}(-\d{1,2})?$/.test(String(wc?.transitDays ?? "").trim()) ? String(wc!.transitDays).trim() : "1-3",
    returnDays: Number.isFinite(r) && r >= 14 ? Math.min(365, Math.round(r)) : 14,
    returnPayer: wc?.returnShippingPayer === "buyer" ? "buyer" : "seller",
  };
}

/** İade kargo ücretinin kimde olduğu — tüm sayfalarda AYNI cümle. */
export function returnShippingText(f: StoreFacts): string {
  return f.returnPayer === "seller"
    ? "İade gönderimi, belirttiğimiz anlaşmalı kargo firması ile ücretsizdir (kargo bedelini biz karşılarız). Başka bir kargo firmasıyla gönderilen iadelerin kargo bedeli alıcıya aittir."
    : "İade gönderiminin kargo bedeli alıcıya aittir. Ürün ayıplı/hatalı ya da yanlış gönderilmişse iade kargo bedelini biz karşılarız.";
}

/** Hazırlık + taşıma süresi — tek cümle (hazırlık süresi gizlenmez). */
export function deliveryText(f: StoreFacts): string {
  const handling = f.handlingDays === 0 ? "aynı iş günü" : `en geç ${f.handlingDays} iş günü içinde`;
  return `Siparişler ödeme onayından sonra ${handling} kargoya verilir; kargo firmasına teslimden sonra teslimat, adrese göre genellikle ${f.transitDays} iş günü sürer.`;
}

/** Ana sayfa güven şeridi — YALNIZ gerçek ayarlardan (AI USP'si kullanılmaz). Türkçe (TR mağaza varsayılanı). */
export function factUsps(bp: StoreBlueprint): StoreUsp[] {
  const f = storeFacts(bp);
  const out: StoreUsp[] = [];
  if (!(bp.language ?? "tr_TR").toLowerCase().startsWith("tr")) {
    // Türkçe dışı mağaza: aynı gerçekler İngilizce (diğer diller İngilizceye düşer — i18n.ts ile aynı kural).
    if (f.free) out.push({ icon: "fas fa-truck", title: "Free Shipping", text: `On orders over ${f.free} ₺` });
    else if (f.flat) out.push({ icon: "fas fa-truck", title: "Shipping", text: `${f.flat} ₺ per order` });
    out.push({ icon: "fas fa-box", title: "Fast Handling", text: f.handlingDays === 0 ? "Ships the same business day" : `Ships within ${f.handlingDays} business days` });
    out.push({ icon: "fas fa-undo", title: "Easy Returns", text: `${f.returnDays}-day returns from delivery` });
    out.push({ icon: "fas fa-lock", title: "Secure Payment", text: "SSL-encrypted checkout" });
    return out.slice(0, 4);
  }
  if (f.free) out.push({ icon: "fas fa-truck", title: "Ücretsiz Kargo", text: `${f.free} ₺ ve üzeri siparişlerde` });
  else if (f.flat) out.push({ icon: "fas fa-truck", title: "Kargo Ücreti", text: `Tüm siparişlerde ${f.flat} ₺` });
  out.push({ icon: "fas fa-box", title: "Hızlı Hazırlık", text: f.handlingDays === 0 ? "Siparişler aynı iş günü kargoda" : `En geç ${f.handlingDays} iş günü içinde kargoda` });
  out.push({ icon: "fas fa-undo", title: "Kolay İade", text: `Teslimattan itibaren ${f.returnDays} gün içinde iade` });
  out.push({ icon: "fas fa-lock", title: "Güvenli Ödeme", text: "SSL ile şifrelenmiş ödeme sayfası" });
  return out.slice(0, 4);
}

/** Doğrulanamayan / yanıltıcı olabilecek ifadeler (Merchant "güvenilir olmayan iddialar" + sahte aciliyet/ilişki). */
const RISKY: { re: RegExp; why: string }[] = [
  { re: /aynı\s*gün\s*(kargo|teslim|gönderi)|same[-\s]day/iu, why: "aynı gün kargo/teslimat vaadi (hazırlık süresi ayarınız 0 değilse yanıltıcı)" },
  { re: /\b(24|48)\s*saat(te)?\s*(içinde\s*)?(kargo|teslim)/iu, why: "saat bazlı teslimat vaadi" },
  { re: /\ben\s*ucuz\b|piyasanın\s*en|cheapest|lowest\s*price/iu, why: "\"en ucuz\" iddiası (kanıtlanamaz)" },
  { re: /%\s*100|yüzde\s*yüz|100%/iu, why: "\"%100\" iddiası" },
  { re: /\borijinal\b|\borjinal\b|\bgenuine\b|\boriginal\b/iu, why: "\"orijinal\" ifadesi (muadil ürün satılıyorsa yanıltıcı)" },
  { re: /garanti(li|si)?\b|guarantee/iu, why: "garanti iddiası (yazılı garanti koşulu yoksa)" },
  { re: /7\s*\/\s*24|24\s*\/\s*7/iu, why: "7/24 destek vaadi" },
  { re: /binlerce|on\s*binlerce|milyonlarca|thousands of|\d{1,3}[.,]?\d{3}\+?\s*(mutlu|müşteri)/iu, why: "doğrulanamayan müşteri sayısı" },
  { re: /koşulsuz\s*iade|unconditional/iu, why: "\"koşulsuz iade\" (iade şartlarıyla çelişir)" },
  { re: /\b(resmi|yetkili)\s*(satıcı|bayi|distribütör|mağaza)|official\s*(store|dealer)|authori[sz]ed\s*(dealer|seller)/iu, why: "resmi/yetkili satıcı ilişkisi iması" },
  { re: /sınırlı\s*süre|son\s*\d+\s*(saat|gün)|kaçırma|limited\s*time/iu, why: "süre sınırı olmayan sahte aciliyet" },
  { re: /mucize|tedavi\s*eder|şifa|miracle|cures?\b/iu, why: "sağlık/mucize iddiası" },
  { re: /%\s*\d{2}\s*'?\s*(e|ye|a|ya)?\s*varan\s*indirim|up to \d+% off/iu, why: "\"%X'e varan indirim\" (gerçek indirim yoksa)" },
];

export interface ClaimWarning { where: string; text: string; why: string }

/** Kurucunun siteye yazacağı tüm metinleri riskli ifadeler için tarar. */
export function claimWarnings(bp: StoreBlueprint): ClaimWarning[] {
  const p = bp.plan;
  const items: [string, string | undefined][] = [
    ["Mağaza adı", p.storeName], ["Slogan", p.tagline], ["Hero başlık", p.hero?.heading], ["Hero alt metin", p.hero?.sub],
    ["Kategori şeridi", `${p.categoryBand?.heading ?? ""} ${p.categoryBand?.text ?? ""}`], ["Hakkımızda", p.about?.body],
    ["CTA", `${p.cta?.heading ?? ""} ${p.cta?.text ?? ""}`],
    ...(p.usps ?? []).map((u, i) => [`Avantaj ${i + 1}`, `${u.title} ${u.text}`] as [string, string]),
    ...(p.faq ?? []).map((q, i) => [`SSS ${i + 1}`, `${q.q} ${q.a}`] as [string, string]),
    ...(p.promoBanners ?? []).map((b, i) => [`Banner ${i + 1}`, `${b.heading} ${b.sub}`] as [string, string]),
    ...(p.productBlocks ?? []).map((b, i) => [`Ürün bloğu ${i + 1}`, b.heading] as [string, string]),
  ];
  const f = storeFacts(bp);
  return items.flatMap(([where, text]) => textClaims(where, text, f.handlingDays));
}

/**
 * Riskli ifadeleri kuralla temizler (AI düzeltmesinden sonra kalanlar için son güvence). Anlamı koruyan yumuşak karşılık varsa
 * o, yoksa ifade silinir. handlingDays 0 ise "aynı gün kargo" doğru beyandır, dokunulmaz.
 */
export function stripClaims(text: string, handlingDays?: number): string {
  const subs: [RegExp, string][] = [
    [/\ben\s*ucuz\b|piyasanın\s*en\s*\S+|cheapest|lowest\s*price/giu, "uygun fiyatlı"],
    [/koşulsuz\s*iade/giu, "kolay iade"],
    [/binlerce|on\s*binlerce|milyonlarca|thousands of/giu, "birçok"],
    [/\d{1,3}[.,]?\d{3}\+?\s*(mutlu\s*)?müşteri\w*/giu, "müşterilerimiz"],
    [/\b(resmi|yetkili)\s*(satıcı|bayi|distribütör|mağaza)\w*|official\s*(store|dealer)|authori[sz]ed\s*(dealer|seller)/giu, "satıcı"],
    [/%\s*\d{2}\s*'?\s*(e|ye|a|ya)?\s*varan\s*indirim\w*|up to \d+% off/giu, ""],
    [/%\s*100|yüzde\s*yüz|100%/giu, ""],
    [/\borijinal\b|\borjinal\b|\bgenuine\b|\boriginal\b/giu, ""],
    [/\bgaranti(li|si)?\b|guarantee\w*/giu, ""],
    [/7\s*\/\s*24|24\s*\/\s*7/giu, ""],
    [/sınırlı\s*süre\w*|son\s*\d+\s*(saat|gün)\w*|kaçırma\w*|limited\s*time/giu, ""],
    [/mucize\w*|tedavi\s*eder|şifa\w*|miracle|cures?\b/giu, ""],
    [/\b(24|48)\s*saat(te)?\s*(içinde\s*)?(kargo|teslim)\w*/giu, "hızlı kargo"],
  ];
  if (handlingDays !== 0) subs.push([/aynı\s*gün\s*(kargo|teslim|gönderi)\w*|same[-\s]day/giu, "hızlı kargo"]);
  let t = text;
  for (const [re, to] of subs) t = t.replace(re, to);
  t = t.replace(/\s{2,}/g, " ").replace(/\s+([,.!?;:])/g, "$1").replace(/<(p|li|strong|em)>\s+/g, "<$1>").replace(/^[\s,.;:–—-]+/, "").trim();
  // Cümle büyük harfle başlıyorduysa öyle kalsın ("Koşulsuz iade" → "Kolay iade").
  const first = text.trim().charAt(0);
  if (first && first === first.toLocaleUpperCase("tr-TR") && first !== first.toLocaleLowerCase("tr-TR")) t = t.charAt(0).toLocaleUpperCase("tr-TR") + t.slice(1);
  return t;
}

/** Tek metnin riskli ifadeleri (Pivomart kurucusu bileşen metinlerini tek tek tarar). handlingDays 0 → "aynı gün" doğru beyan. */
export function textClaims(where: string, text: string | null | undefined, handlingDays?: number): ClaimWarning[] {
  if (!text) return [];
  const out: ClaimWarning[] = [];
  for (const r of RISKY) {
    if (!r.re.test(text)) continue;
    if (r.why.startsWith("aynı gün") && handlingDays === 0) continue;
    out.push({ where, text: text.slice(0, 140), why: r.why });
  }
  return out;
}

export interface ChecklistItem { key: string; ok: boolean; label: string; hint?: string; blocking: boolean }

/** Kurulum öncesi Merchant uygunluk listesi. blocking = karşılanmadan kurulum başlamaz (işletme kimliği). */
export function merchantChecklist(bp: StoreBlueprint, storeUrl?: string): ChecklistItem[] {
  const c = bp.company;
  const f = storeFacts(bp);
  const addr = (c.address ?? "").trim();
  // Bariz yer tutucular (kelime sınırlı: "Demokrasi Mah.", "Örnek Mah." gibi GERÇEK adresler engellenmez).
  const fake = /\b(demo|test|lorem|ipsum)\b|xxx|000\s*00\s*00|\.local\b/i;
  return [
    { key: "legal", blocking: true, ok: !!c.legalName?.trim() && !fake.test(c.legalName), label: "Satıcı ünvanı (gerçek işletme adı)", hint: "Ayarlar > Firma bilgileri" },
    { key: "address", blocking: true, ok: addr.length >= 10 && !!c.city?.trim() && !fake.test(addr), label: "Açık fiziksel adres + şehir", hint: "Sanal/sahte adres Merchant'ta ağır ihlaldir" },
    { key: "phone", blocking: true, ok: (c.phone ?? "").replace(/\D/g, "").length >= 10 && !fake.test(c.phone ?? ""), label: "Telefon numarası" },
    { key: "email", blocking: true, ok: /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(c.email ?? "") && !/\.local$|example\./i.test(c.email ?? ""), label: "Gerçek e-posta adresi" },
    { key: "tax", blocking: false, ok: !!(c.taxNumber?.trim() || c.mersis?.trim()), label: "Vergi no / MERSİS (sözleşmelerde)" },
    { key: "shipping", blocking: false, ok: !!(f.free || f.flat), label: "Kargo ücreti ya da ücretsiz kargo eşiği tanımlı", hint: "Kargo masrafı sipariş öncesi açıkça görünmeli" },
    { key: "handling", blocking: false, ok: Number.isFinite(Number(bp.wc?.handlingDays)), label: `Kargoya verilme süresi (şu an: ${f.handlingDays} iş günü)` },
    { key: "returns", blocking: false, ok: Number(bp.wc?.returnDays ?? 14) >= 14, label: `İade süresi (şu an: ${f.returnDays} gün, iade kargo: ${f.returnPayer === "seller" ? "satıcı öder" : "alıcı öder"})` },
    { key: "ssl", blocking: false, ok: !storeUrl || /^https:\/\//i.test(storeUrl), label: "Site HTTPS (SSL) ile açılıyor" },
    { key: "claims", blocking: false, ok: claimWarnings(bp).length === 0, label: "Doğrulanamayan iddia yok (aynı gün kargo, en ucuz, orijinal, %100…)" },
  ];
}
