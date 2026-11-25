// Dosyadan feed (tedarikçi XML'i dosya olarak paylaşıyorsa): yüklenen dosya public/uploads/feeds/f-<32 hex>.xml
// adresinde (tahmin edilemez ad) durur ve feed'in XML URL'i bu adres olur → senkron/önizleme/zamanlama aynen çalışır.
// Güncellemek için dosya yeniden yüklenir (yeni ad); eski dosya feed kaydedilince silinir. Saf + istemci güvenli.
export const FEED_FILE_CHUNK_BYTES = 6 * 1024 * 1024; // nginx gövde sınırı 12 MB
export const FEED_FILE_MAX_BYTES = 300 * 1024 * 1024;
export const FEED_FILE_DIR = "feeds";

const FILE_RE = /\/uploads\/feeds\/(f-[a-f0-9]{32}\.xml)$/;

/** URL bizim yüklediğimiz bir feed dosyasını mı gösteriyor? Öyleyse dosya adını döner. */
export function feedFileName(url: string | null | undefined): string | null {
  const m = FILE_RE.exec(String(url ?? "").trim().split(/[?#]/)[0]);
  return m ? m[1] : null;
}

/** İlk baytlar XML'e benziyor mu (BOM / boşluk sonrası "<")? UTF-16 BOM'u da kabul eder. */
export function looksLikeXml(head: Uint8Array): boolean {
  if (head.length >= 2 && ((head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff))) return true;
  let i = head.length >= 3 && head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf ? 3 : 0;
  while (i < head.length && (head[i] === 0x20 || head[i] === 0x09 || head[i] === 0x0a || head[i] === 0x0d)) i++;
  return i < head.length && head[i] === 0x3c; // "<"
}
