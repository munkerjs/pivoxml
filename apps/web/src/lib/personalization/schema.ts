// Ürün kişiselleştirme (saf; istemci de import eder). Kart ayarı master_stock_cards.personalization (0212) →
// Woo meta `_vst_personalization` (JSON) → eklenti (≥0.77.0, VST_Personalization) ürün sayfasında "Sepete ekle"nin
// üstüne alanları çizer, doğrular, dosyaları güvenli yükler, sepete/siparişe yazar. Sipariş kalemi gizli meta `_vst_pz`
// (yapısal) → panel sipariş detayı (`parseWooPersonalization`).

export type PzType = "text" | "textarea" | "select" | "color" | "checkbox" | "image" | "file";
export interface PzOption { label: string; price?: number; hex?: string }
export interface PzField {
  id: string;
  type: PzType;
  label: string;
  help?: string;
  required: boolean;
  placeholder?: string;
  /** text/textarea: en çok karakter. */
  maxLength?: number;
  /** select/color seçenekleri. */
  options?: PzOption[];
  /** Alan doldurulunca/işaretlenince eklenecek fiyat (sitenin para birimi, KDV dahil). select/color'da seçenek fiyatı ayrıca eklenir. */
  price?: number;
  /** image/file: izinli uzantılar (PZ_UPLOAD_EXTS içinden). */
  accept?: string[];
  /** image/file: en büyük dosya (MB). */
  maxMb?: number;
}
export interface MscPersonalization { enabled: boolean; fields: PzField[] }

export const PZ_TYPES: { value: PzType; label: string; hint: string }[] = [
  { value: "text", label: "Kısa metin", hint: "İsim, baş harf, tarih…" },
  { value: "textarea", label: "Uzun metin", hint: "Not, mesaj, adres…" },
  { value: "select", label: "Seçim listesi", hint: "Yazı tipi, boyut, model…" },
  { value: "color", label: "Renk seçimi", hint: "Renk kutucukları" },
  { value: "checkbox", label: "Onay kutusu", hint: "Hediye paketi vb. ek seçenek" },
  { value: "image", label: "Görsel yükleme", hint: "Fotoğraf, logo" },
  { value: "file", label: "Dosya yükleme", hint: "PDF, vektör, 3D model…" },
];
export const PZ_IMAGE_EXTS = ["jpg", "jpeg", "png", "webp", "gif", "heic"];
export const PZ_UPLOAD_EXTS = [...PZ_IMAGE_EXTS, "pdf", "dxf", "stl", "3mf", "obj", "txt"];
export const PZ_MAX_FIELDS = 10;
export const PZ_MAX_OPTIONS = 30;
export const PZ_MAX_MB = 50;
export const PZ_DEFAULT_MB = 10;

const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");
const money = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(Math.min(n, 1_000_000) * 100) / 100 : undefined;
};
export function pzSlug(s: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" };
  return s.toLocaleLowerCase("tr-TR").replace(/[çğıöşü]/g, (c) => map[c] ?? c).normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24);
}

/** Paneldeki taslağı temizler: geçersiz alan atılır, kimlikler tekil yapılır. Hiç alan yoksa null. */
export function normalizePersonalization(raw: unknown): MscPersonalization | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const list = Array.isArray(o.fields) ? o.fields : [];
  const seen = new Set<string>();
  const fields: PzField[] = [];
  for (const r of list.slice(0, PZ_MAX_FIELDS)) {
    const f = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    const type = PZ_TYPES.some((t) => t.value === f.type) ? (f.type as PzType) : null;
    const label = str(f.label, 80);
    if (!type || !label) continue;
    let id = pzSlug(str(f.id, 24) || label) || "alan";
    for (let i = 2; seen.has(id); i++) id = `${id.slice(0, 21)}_${i}`;
    seen.add(id);
    const out: PzField = { id, type, label, required: f.required === true };
    const help = str(f.help, 200); if (help) out.help = help;
    const price = money(f.price); if (price) out.price = price;
    if (type === "text" || type === "textarea") {
      const ph = str(f.placeholder, 80); if (ph) out.placeholder = ph;
      const max = Math.floor(Number(f.maxLength));
      out.maxLength = Number.isFinite(max) && max > 0 ? Math.min(max, type === "text" ? 200 : 2000) : type === "text" ? 40 : 500;
    }
    if (type === "select" || type === "color") {
      const opts = (Array.isArray(f.options) ? f.options : []).slice(0, PZ_MAX_OPTIONS).map((x) => {
        const p = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
        const opt: PzOption = { label: str(p.label, 60) };
        const pr = money(p.price); if (pr) opt.price = pr;
        if (type === "color") { const hex = String(p.hex ?? "").trim(); opt.hex = /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : "#cccccc"; }
        return opt;
      }).filter((x) => x.label);
      const uniq = opts.filter((x, i) => opts.findIndex((y) => y.label === x.label) === i);
      if (!uniq.length) continue;
      out.options = uniq;
    }
    if (type === "checkbox") out.required = false; // zorunlu onay kutusu anlamsız (kişiselleştirme, sözleşme değil)
    if (type === "image" || type === "file") {
      const allowed = type === "image" ? PZ_IMAGE_EXTS : PZ_UPLOAD_EXTS;
      const acc = (Array.isArray(f.accept) ? f.accept : []).map((e) => String(e).toLowerCase().replace(/^\./, "")).filter((e) => allowed.includes(e));
      out.accept = acc.length ? [...new Set(acc)] : type === "image" ? ["jpg", "jpeg", "png", "webp"] : ["pdf", "jpg", "jpeg", "png"];
      const mb = Math.floor(Number(f.maxMb));
      out.maxMb = Number.isFinite(mb) && mb > 0 ? Math.min(mb, PZ_MAX_MB) : PZ_DEFAULT_MB;
    }
    fields.push(out);
  }
  if (!fields.length) return null;
  return { enabled: o.enabled !== false, fields };
}

/** Woo meta değeri: etkin + alanlı ayar JSON'u, yoksa "" (eklenti boşu "kişiselleştirme yok" sayar). */
export function personalizationMeta(p: MscPersonalization | null | undefined): string {
  return p && p.enabled && p.fields.length ? JSON.stringify({ v: 1, fields: p.fields }) : "";
}

/** Woo meta `_vst_personalization`: kartta ayar varsa her yayında, yoksa yalnız kaldırma bekliyorsa ("" = kapalı).
 *  Ayarsız binlerce üründe boş meta satırı açmamak için başka durumda gönderilmez. */
export function personalizationMetaFor(msc: { personalization?: unknown }, pending?: string[] | null): { key: string; value: string }[] {
  if (!msc.personalization && !(pending ?? []).includes("personalization")) return [];
  return [{ key: "_vst_personalization", value: personalizationMeta(normalizePersonalization(msc.personalization)) }];
}

/** Sipariş kaleminin kişiselleştirme değeri (eklentinin `_vst_pz` gizli meta'sı). */
export interface PzValue { id: string; label: string; type: PzType; value: string; url?: string; price?: number }

/** Woo sipariş kalemi meta_data → kişiselleştirme değerleri (yoksa boş). */
export function parseWooPersonalization(line: Record<string, unknown>): PzValue[] {
  const meta = Array.isArray(line.meta_data) ? (line.meta_data as { key?: string; value?: unknown }[]) : [];
  const hit = meta.find((m) => m?.key === "_vst_pz")?.value;
  let arr: unknown = hit;
  if (typeof hit === "string") { try { arr = JSON.parse(hit); } catch { return []; } }
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, PZ_MAX_FIELDS).map((x) => {
    const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const type = PZ_TYPES.some((t) => t.value === r.type) ? (r.type as PzType) : "text";
    const url = typeof r.url === "string" && /^https:\/\//i.test(r.url) ? r.url.slice(0, 500) : undefined;
    const v: PzValue = { id: str(r.id, 24), label: str(r.label, 80), type, value: typeof r.value === "string" ? r.value.slice(0, 2000) : "" };
    if (url) v.url = url;
    const pr = money(r.price); if (pr) v.price = pr;
    return v;
  }).filter((v) => v.label && (v.value || v.url));
}
