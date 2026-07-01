export const MATCH_METHODS = [
  { key: "sku_sku", label: "SKU → SKU" },
  { key: "barcode_barcode", label: "Barkod → Barkod" },
  { key: "xmlid_sku", label: "XML ID → SKU" },
  { key: "xmlid_barcode", label: "XML ID → Barkod" },
] as const;
export type MatchMethod = (typeof MATCH_METHODS)[number]["key"];

export const FEED_CURRENCIES = ["TRY", "USD", "EUR", "GBP"] as const;
export type FeedCurrency = (typeof FEED_CURRENCIES)[number];

export const FX_SOURCES = [
  { key: "tcmb", label: "TCMB (otomatik)" },
  { key: "manual", label: "Manuel" },
  { key: "xml", label: "XML Üzerinden Kur" },
] as const;

export const ENCODINGS = ["UTF-8", "ISO-8859-9", "windows-1254", "ISO-8859-1", "windows-1252", "UTF-16LE", "US-ASCII"] as const;

export const USER_AGENTS = [
  { key: "chrome", label: "Chrome (Masaüstü)", value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36" },
  { key: "firefox", label: "Firefox", value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0" },
  { key: "safari", label: "Safari", value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15" },
  { key: "edge", label: "Edge", value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 Edg/124.0" },
  { key: "googlebot", label: "Googlebot", value: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" },
  { key: "curl", label: "cURL", value: "curl/8.4.0" },
  { key: "manual", label: "Manuel (kendim gireceğim)", value: "" },
] as const;

export const CRON_PRESETS = [
  { key: "*/5 * * * *", label: "Her 5 dakika" },
  { key: "*/10 * * * *", label: "Her 10 dakika" },
  { key: "*/15 * * * *", label: "Her 15 dakika" },
  { key: "*/30 * * * *", label: "Her 30 dakika" },
  { key: "0 * * * *", label: "Saatlik" },
  { key: "0 */2 * * *", label: "Her 2 saat" },
  { key: "0 */3 * * *", label: "Her 3 saat" },
  { key: "0 */6 * * *", label: "Her 6 saat" },
  { key: "0 */12 * * *", label: "Her 12 saat" },
  { key: "0 0 * * *", label: "Her gün gece yarısı" },
  { key: "manual", label: "Manuel cron girişi" },
] as const;
