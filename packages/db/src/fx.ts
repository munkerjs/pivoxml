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
  const res = await fetchImpl(TCMB_URL);
  if (!res.ok) throw new Error(`TCMB ${res.status}`);
  const xml = await res.text();
  return { rate: parseTcmbUsdTry(xml), source: "tcmb" };
}
