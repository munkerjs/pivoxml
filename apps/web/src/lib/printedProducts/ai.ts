// Baskılı ürün AI analizi — istem + yanıt normalizasyonu (saf; istemci de tipleri import eder).
// Ağ çağrısı analyze.ts'de. Çıktı: Türkçe ad/açıklama/SEO + kategori önerisi (paneldeki ağaçtan ya da yeni yol) +
// görsel üretimi için İngilizce nesne tarifi + marka/karakter (telif) uyarısı.
import type { PrintPageData } from "./parse";
import { PRINT_SITE_LABEL, type PrintSite } from "./sites";

export interface CategoryChoice {
  /** Paneldeki mevcut kategori: değer (yaprak adı) + görünen yol. */
  existing: { value: string; label: string } | null;
  /** Önerilen yeni kategori yolu (kökten yaprağa, ≤3 düzey); existing varsa boş. */
  newPath: string[];
  reason: string;
}

export interface PrintedAnalysis {
  name: string;
  shortDescription: string;
  longDescription: string;
  metaTitle: string;
  metaDescription: string;
  metaKeywords: string[];
  sefUrl: string;
  category: CategoryChoice;
  /** AI görsel üretimi için nesnenin İngilizce görsel tarifi (şekil, renk, doku, ölçek). */
  visualPrompt: string;
  /** Sade Türkçe uyarılar (ör. tanınmış marka/karakter içeren tasarım). */
  warnings: string[];
}

export const PRINTED_SYSTEM = `Sen Türkiye'de 3D yazıcıyla üretilmiş ürün satan bir e-ticaret mağazası için çalışan kıdemli içerik editörüsün.
Sana bir 3D model sayfasından okunan bilgiler verilir. Bu modelden BASILACAK fiziksel ürün için Türkçe satış içeriği hazırla.

KURALLAR:
- Ürün adı Türkçe, doğal ve aranabilir olsun (ör. "Geometrik Saksı – Low Poly, 10 cm"). Kaynak sitenin adını, tasarımcıyı, "STL", "3D model", "dosya", "indir" ifadelerini ADA koyma.
- Ürün dosya değil, BASILMIŞ fiziksel nesnedir. Açıklamada "3D baskı ile üretilir" bilgisini ver; malzeme yalnız verilmişse yaz.
- Uydurma yok: ölçü, malzeme, ağırlık, dayanıklılık, gıdaya uygunluk, su geçirmezlik, sertifika gibi bilgileri yalnız verilende varsa yaz.
- Google Merchant uyumu: "orijinal", "lisanslı", "resmi ürün", "en ucuz", "aynı gün kargo", "ücretsiz iade" gibi iddialar YASAK. Başka bir markanın adıyla BAŞLAMA.
- Tasarım tanınmış bir marka, film/oyun/çizgi film karakteri, logo veya ünlü kişi içeriyorsa warnings'e sade Türkçe bir uyarı yaz (marka/telif riski) ve ürün adında o markayı kullanma.
- Yapay zeka klişelerinden kaçın ("dünyasına adım atın", "olmazsa olmaz"). Uzun açıklama: tek <h2>, ardından <h3> bölümleri, <p>, <ul><li>. Bağlantı (<a>) KOYMA.
- KATEGORİ: Önce verilen MEVCUT KATEGORİLER listesinden en uygun olanı seç ("existing" alanına listedeki yolu AYNEN yaz). Hiçbiri gerçekten uygun değilse "existing": null ver ve "newPath" ile açılacak yeni yolu öner (kökten yaprağa en çok 3 düzey, Türkçe, mümkünse mevcut bir üst kategorinin altına).
- visualPrompt: Nesnenin kendisini İngilizce, 1-3 cümleyle tarif et (şekil, oranlar, desen/doku, renk önerisi, yaklaşık boyut). Arka plan, metin, logo, filigran YAZMA.

ÇIKTI: SADECE geçerli JSON:
{"name":"...","shortDescription":"<p>...</p>","longDescription":"<h2>...</h2>...","metaTitle":"≤60 karakter","metaDescription":"70-160 karakter","metaKeywords":["..."],"sefUrl":"kucuk-harf-tireli","category":{"existing":"Ana › Alt" | null,"newPath":["Ana","Alt"],"reason":"kısa gerekçe"},"visualPrompt":"...","warnings":["..."]}`;

/** Kullanıcı istemi: kaynak verisi + kategori listesi (en çok 400 yol). */
export function buildPrintedPrompt(site: PrintSite, d: PrintPageData, categoryLabels: string[], note?: string): string {
  const dims = d.dimensions ? `${d.dimensions.en} × ${d.dimensions.boy} × ${d.dimensions.yukseklik} cm` : "";
  const lines = [
    `Kaynak: ${PRINT_SITE_LABEL[site]} (bu adı içerikte KULLANMA)`,
    `Model adı (orijinal dil): ${d.title}`,
    d.sourceCategory ? `Kaynak sitedeki kategori: ${d.sourceCategory}` : "",
    d.tags.length ? `Etiketler: ${d.tags.join(", ")}` : "",
    d.materials.length ? `Malzeme: ${d.materials.join(", ")}` : "",
    dims ? `Ölçü (sayfadan): ${dims}` : "",
    d.description ? `Model açıklaması (çevirip uyarla, birebir kopyalama):\n${d.description.slice(0, 3000)}` : "",
    note?.trim() ? `\nSATICININ NOTU (öncelikli): ${note.trim().slice(0, 600)}` : "",
    `\nMEVCUT KATEGORİLER (yol biçiminde):\n${categoryLabels.length ? categoryLabels.slice(0, 400).map((c) => `- ${c}`).join("\n") : "(hiç kategori yok — newPath öner)"}`,
  ];
  return lines.filter(Boolean).join("\n");
}

const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const plain = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
/** Yalnız izinli basit etiketler kalır (a/script/style/iframe vb. atılır, özellikler silinir). */
export function cleanHtml(s: string): string {
  return s
    .replace(/<(script|style|iframe|object)[\s\S]*?<\/\1>/gi, "")
    .replace(/<(\/?)([a-z0-9]+)[^>]*>/gi, (_m, close: string, tag: string) => (/^(h2|h3|h4|p|ul|ol|li|strong|b|em|i|br|table|tr|td|th|thead|tbody)$/i.test(tag) ? `<${close}${tag.toLowerCase()}>` : ""))
    .trim();
}
export function slugifyTr(s: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", i: "i", ö: "o", ş: "s", ü: "u" };
  return s.toLocaleLowerCase("tr-TR").replace(/[çğıiöşü]/g, (c) => map[c] ?? c).normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 90);
}

/** Merchant'ta riskli ifadeleri kısa metinlerden (ad/meta) atar. */
const RISKY = /(?<![\p{L}\d])(orijinal|original|lisanslı|resmi ürün|en ucuz|aynı gün kargo|ücretsiz iade)(?![\p{L}\d])/giu;

/** AI yanıtını doğrular/temizler; kategoriyi paneldeki listeyle eşler. options = {value,label} (label = "Ana › Alt"). */
export function normalizePrintedAnalysis(raw: unknown, options: { value: string; label: string }[], fallbackTitle: string): PrintedAnalysis {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const name = (str(o.name, 150) || fallbackTitle.slice(0, 150)).replace(RISKY, "").replace(/\s{2,}/g, " ").trim();
  const metaTitle = plain(str(o.metaTitle, 200)).replace(RISKY, "").trim().slice(0, 70);
  const metaDescription = plain(str(o.metaDescription, 400)).replace(RISKY, "").trim().slice(0, 170);
  const kws = Array.isArray(o.metaKeywords) ? o.metaKeywords.map((k) => plain(String(k)).slice(0, 60)).filter(Boolean).slice(0, 12) : [];
  const sef = slugifyTr(str(o.sefUrl, 120) || name);

  const cat = (o.category && typeof o.category === "object" ? o.category : {}) as Record<string, unknown>;
  const key = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/\s*(›|>|\/)\s*/g, " › ").replace(/\s+/g, " ").trim();
  const want = typeof cat.existing === "string" ? key(cat.existing) : "";
  const existing = want ? options.find((c) => key(c.label) === want) ?? options.find((c) => key(c.label).endsWith(` › ${want}`) || key(c.value) === want) ?? null : null;
  const newPath = existing ? [] : (Array.isArray(cat.newPath) ? cat.newPath : typeof cat.newPath === "string" ? cat.newPath.split(/›|>|\//) : [])
    .map((p) => plain(String(p)).slice(0, 60)).filter(Boolean).slice(0, 3);

  const warnings = Array.isArray(o.warnings) ? o.warnings.map((w) => plain(String(w)).slice(0, 300)).filter(Boolean).slice(0, 5) : [];
  return {
    name,
    shortDescription: cleanHtml(str(o.shortDescription, 2000)),
    longDescription: cleanHtml(str(o.longDescription, 12000)),
    metaTitle, metaDescription, metaKeywords: kws, sefUrl: sef,
    category: { existing: existing ? { value: existing.value, label: existing.label } : null, newPath, reason: plain(str(cat.reason, 300)) },
    visualPrompt: plain(str(o.visualPrompt, 800)),
    warnings,
  };
}

// ── "AI ile Düzenle": kullanıcının yazdığı / AI'ın ürettiği kısa ya da uzun açıklamayı bir talimata göre yeniden yazar. ──
export type PrintedEditField = "short" | "long";
export const PRINTED_EDIT_PRESETS = [
  { id: "shorter", label: "Kısalt", instruction: "Metni anlamını koruyarak belirgin biçimde kısalt." },
  { id: "longer", label: "Genişlet", instruction: "Metni daha ayrıntılı ve açıklayıcı yap; yalnız metinde zaten olan bilgileri aç, yeni özellik uydurma." },
  { id: "bullets", label: "Maddele", instruction: "Öne çıkan bilgileri madde işaretli liste (<ul><li>) olarak düzenle." },
  { id: "warm", label: "Samimi", instruction: "Tonu daha sıcak ve samimi yap, abartıya kaçma." },
  { id: "pro", label: "Profesyonel", instruction: "Tonu daha profesyonel ve net yap." },
  { id: "seo", label: "SEO uyumlu", instruction: "Ürün adındaki ana arama ifadelerini doğal biçimde metne yerleştir; anahtar kelime doldurma yapma." },
  { id: "fix", label: "Yazım düzelt", instruction: "Yalnız yazım, noktalama ve dil bilgisi hatalarını düzelt; içeriği değiştirme." },
] as const;

export const PRINTED_EDIT_SYSTEM = `Sen Türkiye'de 3D yazıcıyla üretilmiş ürün satan bir e-ticaret mağazasının Türkçe içerik editörüsün.
Sana bir ürün açıklaması (HTML) ve bir düzenleme talimatı verilir. Talimata göre metni yeniden yaz.

KURALLAR:
- Talimat yalnız üslup/biçim/uzunluk içindir; aşağıdaki kuralları EZEMEZ.
- Uydurma yok: metinde olmayan ölçü, malzeme, ağırlık, dayanıklılık, gıdaya uygunluk, su geçirmezlik, sertifika, garanti bilgisi EKLEME.
- Google Merchant uyumu: "orijinal", "lisanslı", "resmi ürün", "en ucuz", "aynı gün kargo", "ücretsiz iade" gibi iddialar YASAK.
- Yapay zeka klişelerinden kaçın ("dünyasına adım atın", "olmazsa olmaz").
- İzinli HTML: h2, h3, p, ul, ol, li, strong, em, br. Bağlantı (<a>), görsel, stil KOYMA.
- Kısa açıklama 1-3 kısa paragraf ya da kısa bir liste olsun, başlık (h2/h3) kullanma.

ÇIKTI: SADECE geçerli JSON: {"html":"..."}`;

export function buildPrintedEditPrompt(input: { field: PrintedEditField; html: string; instruction: string; name?: string }): string {
  return [
    `ALAN: ${input.field === "short" ? "Kısa açıklama" : "Uzun açıklama"}`,
    input.name ? `ÜRÜN ADI: ${input.name.slice(0, 200)}` : "",
    `TALİMAT: ${input.instruction.slice(0, 600)}`,
    "METİN:",
    input.html.slice(0, 12000) || "(boş — ürün adına göre yeni metin yaz)",
  ].filter(Boolean).join("\n");
}

/** AI yanıtı → temiz HTML (izinli etiketler, riskli ifadeler atılır; kısa açıklamada başlık paragrafa döner). */
export function normalizePrintedEdit(raw: unknown, field: PrintedEditField): string {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  let html = cleanHtml(str(o.html, field === "short" ? 3000 : 14000));
  html = html.replace(/>([^<]+)</g, (_m, t: string) => `>${t.replace(RISKY, "").replace(/[ \t]{2,}/g, " ")}<`);
  if (field === "short") html = html.replace(/<(\/?)h[2-4]>/g, "<$1p>");
  return html.trim();
}
