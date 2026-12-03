// serper.dev istemcisi (worker-güvenli: göreli import). POST https://google.serper.dev/search, başlık X-API-KEY.
import { parseSerperResponse, type SerpSnapshot } from "./core";

export class SerperError extends Error {
  constructor(message: string, public billed: boolean) { super(message); }
}

export async function fetchSerper(apiKey: string, q: string, gl: string, hl: string): Promise<SerpSnapshot> {
  let res: Response;
  try {
    res = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: { "X-API-KEY": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ q, gl, hl, num: 10 }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    throw new SerperError(`serper.dev'e ulaşılamadı (${(e as Error).message})`, false);
  }
  if (res.status === 401 || res.status === 403) throw new SerperError("serper.dev API anahtarı geçersiz ya da yetkisiz.", false);
  if (res.status === 429) throw new SerperError("serper.dev arama hakkı bitti ya da istek sınırı aşıldı.", false);
  if (!res.ok) throw new SerperError(`serper.dev hata verdi (HTTP ${res.status}).`, false);
  const json = await res.json().catch(() => null);
  if (!json) throw new SerperError("serper.dev yanıtı okunamadı.", true);
  return parseSerperResponse(q, json);
}
