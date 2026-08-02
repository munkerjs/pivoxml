const TCMB_URL = "https://www.tcmb.gov.tr/kurlar/today.xml";

/** TCMB today.xml içinden USD ForexSelling değerini çeker. */
export function parseTcmbUsdTry(xml: string): number {
  const block = xml.match(/<Currency[^>]*CurrencyCode="USD"[\s\S]*?<\/Currency>/i)?.[0];
  if (!block) throw new Error("USD bloğu bulunamadı");
  const sell = block.match(/<ForexSelling>([\d.]+)<\/ForexSelling>/i)?.[1];
  if (!sell) throw new Error("ForexSelling bulunamadı");
  const n = Number(sell);
  if (!Number.isFinite(n) || n <= 0) throw new Error("Geçersiz kur");
  return n;
}

export function convertUsdToTry(usd: number, rate: number): number {
  return Math.round(usd * rate * 100) / 100;
}

/** Canlı TCMB kuru (USD→TRY ForexSelling). Ağ hatasında throw eder. */
export async function getTryRate(fetchImpl: typeof fetch = fetch): Promise<{ rate: number; source: string }> {
  // TCMB tarayıcı-dışı istekleri UA'sız kesebiliyor (getTcmbRate ile aynı başlık) — feed motoru bu
  // fonksiyonu kullanır; UA olmadan blok yenildiğinde kur sessizce boş kalıp fx_rate=1'e düşerdi.
  const res = await fetchImpl(TCMB_URL, { headers: { "user-agent": "Mozilla/5.0 (compatible; VelocityBot/1.0)" } });
  if (!res.ok) throw new Error(`TCMB ${res.status}`);
  const xml = await res.text();
  return { rate: parseTcmbUsdTry(xml), source: "tcmb" };
}

/** TCMB today.xml içinden istenen para biriminin ForexSelling değerini çeker (USD/EUR/GBP...). */
export function parseTcmbRate(xml: string, code: string): number {
  const block = xml.match(new RegExp(`<Currency[^>]*CurrencyCode="${code}"[\\s\\S]*?</Currency>`, "i"))?.[0];
  if (!block) throw new Error(`${code} bloğu bulunamadı`);
  const sell = block.match(/<ForexSelling>([\d.]+)<\/ForexSelling>/i)?.[1];
  if (!sell) throw new Error("ForexSelling bulunamadı");
  const n = Number(sell);
  if (!Number.isFinite(n) || n <= 0) throw new Error("Geçersiz kur");
  return n;
}

/** Canlı TCMB kuru (1 birim döviz kaç TL). TRY için 1 döner. */
export async function getTcmbRate(code: string, fetchImpl: typeof fetch = fetch): Promise<number> {
  if (code === "TRY") return 1;
  // TCMB, tarayıcı-dışı istekleri UA'sız kesebiliyor — kimlik başlığı gönder.
  const res = await fetchImpl(TCMB_URL, { headers: { "user-agent": "Mozilla/5.0 (compatible; VelocityBot/1.0)" } });
  if (!res.ok) throw new Error(`TCMB ${res.status}`);
  return parseTcmbRate(await res.text(), code);
}

/**
 * Canlı TCMB kurları — XML'i BİR kez çekip istenen kodların TRY karşılığını döndürür (ör. USD/EUR/GBP).
 * Feed motoru bunu kullanır: eskiden yalnız USD çekiliyordu → EUR/GBP ürünlerde priceConverted BOŞ kalıyordu.
 * Ağ/HTTP hatasında THROW eder (çağıran catch'ler → dönüşüm boş, eski davranış). Tek bir kod XML'de yoksa
 * o kod ATLANIR (diğerleri döner). TRY her zaman 1.
 */
export async function getTcmbRates(codes: string[], fetchImpl: typeof fetch = fetch): Promise<Record<string, number>> {
  const res = await fetchImpl(TCMB_URL, { headers: { "user-agent": "Mozilla/5.0 (compatible; VelocityBot/1.0)" } });
  if (!res.ok) throw new Error(`TCMB ${res.status}`);
  const xml = await res.text();
  const out: Record<string, number> = {};
  for (const code of codes) {
    if (code === "TRY") { out.TRY = 1; continue; }
    try { out[code] = parseTcmbRate(xml, code); } catch { /* bu kod XML'de yok → atla */ }
  }
  return out;
}
