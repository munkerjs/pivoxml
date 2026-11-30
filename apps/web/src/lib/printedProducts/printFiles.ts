// Baskı dosyaları (saf; istemci de tipleri/sabitleri import eder — imza fonksiyonları yalnız sunucuda çağrılır).
// Kartın kendi üretim dosyası (.3mf proje = filament/doluluk/plaka ayarları dahil; .stl/.step/.obj yalnız şekil; .gcode dilimlenmiş).
// Dosyalar GİZLİ klasörde (public/uploads/private/…; /uploads rotası private/ altını servis ETMEZ), indirme kısa süreli
// imzalı adresle (/api/print-files/<token>, printToken.ts — node:crypto, yalnız sunucu) — oturumsuz da açılır ki "Bambu Studio'da aç" (bambustudio://open?file=…) çalışsın.

export interface PrintFile { id: string; name: string; ext: PrintExt; size: number; at: string }
export type PrintExt = "3mf" | "stl" | "step" | "stp" | "obj" | "gcode";
export const PRINT_EXTS: PrintExt[] = ["3mf", "stl", "step", "stp", "obj", "gcode"];
export const PRINT_MAX_BYTES = 300 * 1024 * 1024;
export const PRINT_CHUNK_BYTES = 6 * 1024 * 1024;
export const PRINT_MAX_FILES = 10;

/** Dosya adından uzantı ("model.gcode.3mf" → 3mf). Desteklenmiyorsa null. */
export function printExtOf(name: string): PrintExt | null {
  const m = /\.([a-z0-9]+)$/i.exec(String(name ?? "").trim());
  const e = m?.[1].toLowerCase();
  return e && (PRINT_EXTS as string[]).includes(e) ? (e as PrintExt) : null;
}

/** İlk baytlara göre içerik uzantıyla tutarlı mı: 3mf = ZIP ("PK"), step = "ISO-10303", stl ikili/ASCII, obj/gcode düz metin. */
export function sniffPrintFile(ext: PrintExt, head: Uint8Array): boolean {
  const txt = Buffer.from(head.subarray(0, 64)).toString("latin1");
  if (ext === "3mf") return head[0] === 0x50 && head[1] === 0x4b;
  if (ext === "step" || ext === "stp") return /ISO-10303/i.test(txt);
  if (head[0] === 0x50 && head[1] === 0x4b) return false; // ZIP ama uzantı başka → reddet
  if (ext === "stl") return head.length >= 16; // ikili STL'nin sabit imzası yok; ASCII "solid" ile başlar
  // obj / gcode: yazdırılabilir metin olmalı (ikili çalıştırılabilir değil)
  return !/[\x00-\x08\x0e-\x1f]/.test(txt.replace(/[\r\n\t]/g, ""));
}

/** Kaydedilen dosyanın disk adı: <id>.<ext> (id 32 hex). */
export const printDiskName = (f: Pick<PrintFile, "id" | "ext">) => `${f.id}.${f.ext}`;

/** Bambu Studio / PrusaSlicer / OrcaSlicer açma adresi (dilimleyici yüklüyse tarayıcı sorar). */
export function slicerOpenUrl(app: "bambu" | "prusa" | "orca", fileUrl: string): string {
  const scheme = app === "bambu" ? "bambustudio" : app === "prusa" ? "prusaslicer" : "orcaslicer";
  return `${scheme}://open?file=${encodeURIComponent(fileUrl)}`;
}
