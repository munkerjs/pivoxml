// AI Art Director: ürüne (fotoğraf + ad + açıklama + kategori + ölçü/gramaj/paket) kıdemli bir e-ticaret ürün
// fotoğrafçısı ve pazarlamacı gözüyle bakıp ÜRÜNE ÖZEL çekim planı önerir — kaç görsel, her biri ne/neden.
// Metin AI'ı hesabın yönlendirmesiyle (ücretsiz modeller önce) çağrılır; görsel destekleyen modelde ürün fotoğrafı da gider.
import { getActiveAiConfigForTenant, type MscRow } from "@velocity/db";
import { generateText } from "../ai/generate";
import { stripHtml } from "../siteFeeds/xml";
import { AI_TEMPLATES, MAX_SET, detectPackaging } from "./aiCatalog";
import { detectDimensions, detectSpecs } from "./overlay";
import sharp from "sharp";

export type ShotKind = "scene" | "dims" | "spec" | "pack";
export interface DirectorShot { title: string; purpose: string; kind: ShotKind; template: string; direction: string }
export interface DirectorPlan { summary: string; mainImageTip: string; shots: DirectorShot[]; specs: string[] }

const KINDS: ShotKind[] = ["scene", "dims", "spec", "pack"];

export function parseDirectorPlan(raw: string, maxShots: number): DirectorPlan {
  const j = JSON.parse(raw.replace(/^[^{]*/, "").replace(/[^}]*$/, "")) as Record<string, unknown>;
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const tplIds = new Set(AI_TEMPLATES.filter((t) => t.role === "alt").map((t) => t.id));
  const shots = (Array.isArray(j.shots) ? j.shots : []).map((x) => x as Record<string, unknown>).map((x) => ({
    title: str(x.title, 80), purpose: str(x.purpose, 240),
    kind: (KINDS.includes(x.kind as ShotKind) ? x.kind : "scene") as ShotKind,
    template: tplIds.has(String(x.template)) ? String(x.template) : "lifestyle",
    direction: str(x.direction, 300),
  })).filter((x) => x.title && (x.kind !== "scene" || x.direction));
  // Aynı türden özel görselleri tekille (bir ölçü, bir özellik, bir paket yeter).
  const seen = new Set<string>();
  const uniq = shots.filter((x) => (x.kind === "scene" ? true : !seen.has(x.kind) && !!seen.add(x.kind)));
  return {
    summary: str(j.summary, 400), mainImageTip: str(j.mainImageTip, 240),
    shots: uniq.slice(0, maxShots),
    specs: (Array.isArray(j.specs) ? j.specs : []).map((x) => str(x, 40)).filter(Boolean).slice(0, 4),
  };
}

export async function adviseShotPlan(tid: string, msc: Pick<MscRow, "name" | "category" | "brand" | "shortDescription" | "longDescription" | "en" | "boy" | "yukseklik" | "weight" | "orderIncrement">, image: Buffer | null, maxShots = MAX_SET): Promise<DirectorPlan> {
  const cfg = await getActiveAiConfigForTenant(tid);
  if (!cfg) throw new Error("Önce Entegrasyonlar'dan bir AI modeli/anahtarı tanımlayın (ücretsiz modeller de olur).");
  const pack = detectPackaging(msc.name ?? "", msc.orderIncrement);
  const dims = detectDimensions(msc.name ?? "", msc);
  const specs = detectSpecs(msc.name ?? "", msc.weight);
  const desc = stripHtml(`${msc.shortDescription ?? ""} ${msc.longDescription ?? ""}`).slice(0, 2000);
  const templates = AI_TEMPLATES.filter((t) => t.role === "alt").map((t) => `- ${t.id}: ${t.label} (${t.hint})`).join("\n");
  const system = `Sen bir Türk e-ticaret sitesinin kıdemli ÜRÜN FOTOĞRAFÇISI ve PAZARLAMA sanat yönetmenisin. Amacın: bu ürünün satışını artıracak, müşterinin aklındaki soruları (ne işe yarar, ne kadar büyük, nasıl kullanılır, nasıl gelir, kalitesi nasıl) görsellerle cevaplayan EN AZ ve EN ETKİLİ alternatif görsel setini planlamak.
Kurallar:
- Görsel sayısına SEN karar ver (1–${maxShots}); yalnız gerçekten değer katanları öner, sayı doldurma.
- Ana görsel ayrıca beyaz zeminde standartlaştırılır; burada YALNIZ alternatif görselleri planla. mainImageTip'te ana görsel için kısa öneri ver.
- Özel türler: "dims" = ölçü çizimi — YALNIZ "Algılanan ölçü" verildiyse ve boyut satın alma kararını etkiliyorsa (zarf, dosya, kutu, mobilya vb.); ölçü "yok" ise ÖNERME. "spec" = teknik değer etiketi — YALNIZ "Algılanan teknik değerler" verildiyse; "yok" ise ÖNERME. "pack" = paketli/kolili teslim hâli (çoklu adet satılıyorsa). Her özel türden en fazla bir tane.
- "specs" alanına YALNIZ ürün verisindeki ölçülebilir değerleri yaz (ör. "100 mikron", "80 g/m²", "500 ml"); "su geçirmez", "ultra net", "dayanıklı" gibi ölçülemeyen/doğrulanmamış iddialar YAZMA.
- "scene" görselleri için kalıp (template) seç ve "direction" alanına İNGİLİZCE, fotoğrafçıya verilecek kısa sahne tarifi yaz (max 25 kelime; ürünün hangi özelliğini/kullanımını gösterdiği net olsun). Ürüne yazı/logo/sertifika EKLEME önerme; ürün birebir korunacak.
- title ve purpose TÜRKÇE: title = görselin kısa adı; purpose = pazarlama gerekçesi (müşteriye ne anlatıyor).
- Sıralama: en ikna edici görsel önce; ölçü/özellik genelde 2.-3. sırada; paket hâli sonda.
Yalnız JSON döndür: {"summary":"(TR) bu ürün için görsel stratejisi, 1-2 cümle","mainImageTip":"(TR)","specs":["(etiket satırları, örn 80 g/m²)"],"shots":[{"title":"","purpose":"","kind":"scene|dims|spec|pack","template":"<kalıp id>","direction":"(EN, scene için)"}]}`;
  const user = [
    `Ürün: ${msc.name}`, `Marka: ${msc.brand ?? "-"}`, `Kategori: ${msc.category ?? "-"}`,
    `Açıklama: ${desc || "(yok)"}`,
    `Algılanan ölçü: ${dims ? `${dims.width ?? "?"} × ${dims.height ?? "?"}${dims.depth ? ` × ${dims.depth}` : ""} ${dims.unit}` : "yok"}`,
    `Algılanan teknik değerler: ${specs.join(", ") || "yok"}`,
    `Paket: ${pack ? `${pack.qty} adet ${pack.kind}` : "tekli satış"}`,
    `Kullanılabilir sahne kalıpları:\n${templates}`,
    image ? "Ürünün mevcut fotoğrafı ektedir; görünüşüne (malzeme, renk, ambalaj) göre planla." : "",
  ].filter(Boolean).join("\n");
  const imgs = image ? [{ mimeType: "image/jpeg", base64: (await sharp(image).rotate().flatten({ background: "#ffffff" }).resize(768, 768, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer()).toString("base64") }] : [];
  let raw: string;
  try { raw = await generateText({ ...cfg, tenantId: tid }, system, user, 1800, { feature: "product_image_plan", json: true, images: imgs }); }
  catch (e) {
    if (!imgs.length) throw e;
    // Görsel desteklemeyen model → fotoğrafsız tekrar dene.
    raw = await generateText({ ...cfg, tenantId: tid }, system, user, 1800, { feature: "product_image_plan", json: true });
  }
  const plan = parseDirectorPlan(raw, maxShots);
  // Güvenlik ağı: veri yoksa ölçü/özellik sırası düşer; etiket yalnız sayısal (ölçülebilir) değerler — iddia yok.
  if (!dims || !(dims.width || dims.height)) plan.shots = plan.shots.filter((x) => x.kind !== "dims");
  plan.specs = plan.specs.filter((x) => /\d/.test(x));
  if (!plan.specs.length) plan.specs = specs;
  if (!plan.specs.length) plan.shots = plan.shots.filter((x) => x.kind !== "spec");
  if (!plan.shots.length) throw new Error("AI bir çekim planı çıkaramadı — tekrar deneyin.");
  return plan;
}
