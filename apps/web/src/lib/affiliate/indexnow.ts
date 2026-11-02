// Yeni yayınlanan affiliate ürün sayfasını IndexNow'a (Bing/Yandex…) bildirir — sitenin IndexNow anahtarı varsa
// (Site > İzinler). Sessiz, en iyi çaba: hata yayını etkilemez. Worker'dan da çağrılır → göreli/paket import.
export async function pingIndexNow(storeUrl: string, key: string | null | undefined, urls: string[]): Promise<boolean> {
  let host = "";
  try { host = new URL(storeUrl).host; } catch { return false; }
  const list = urls.filter((u) => { try { return new URL(u).host === host; } catch { return false; } });
  if (!key || !host || !list.length) return false;
  try {
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ host, key, keyLocation: `https://${host}/${key}.txt`, urlList: list }),
    });
    return res.ok || res.status === 202;
  } catch { return false; }
}
