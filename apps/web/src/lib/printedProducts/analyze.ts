// Baskılı ürün: model sayfasını oku (bot korumasını AŞMADAN) + AI ile Türkçe içerik/kategori önerisi. Yalnız sunucu.
import { getActiveAiConfigForTenant } from "@velocity/db";
import { safeFetch } from "../safeFetch";
import { generateText, extractJson } from "../ai/generate";
import { detectPrintSource, isBotWall, parsePrintPage, type PrintPageData, type PrintSource } from "./parse";
import { PRINTED_SYSTEM, buildPrintedPrompt, normalizePrintedAnalysis, type PrintedAnalysis } from "./ai";

export type FetchedPage = { html?: string; blocked?: boolean; error?: string };

/** Sayfayı tek, sıradan bir istekle çeker. Robot doğrulaması / 403 / 429 → blocked (kullanıcı HTML yükler). */
export async function fetchPrintPage(url: string): Promise<FetchedPage> {
  try {
    const res = await safeFetch(url, {
      signal: AbortSignal.timeout(25_000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; PivoXML/1.0; +product-import)", Accept: "text/html,application/xhtml+xml", "Accept-Language": "en,tr;q=0.8" },
    });
    if (res.status === 403 || res.status === 429 || res.status === 503) return { blocked: true, error: `Site otomatik okumaya izin vermedi (HTTP ${res.status}).` };
    if (res.status === 404) return { error: "Sayfa bulunamadı (404). Linki kontrol edin." };
    if (!res.ok) return { error: `Sayfa okunamadı (HTTP ${res.status}).` };
    const html = (await res.text()).slice(0, 6_000_000);
    if (isBotWall(html)) return { blocked: true, error: "Site robot doğrulaması istedi." };
    return { html };
  } catch (e) {
    const msg = (e as Error).message ?? "";
    if (/private|public|izin|geçersiz/i.test(msg)) return { error: "Bu adres okunamaz." };
    return { error: "Sayfaya ulaşılamadı (zaman aşımı ya da ağ hatası)." };
  }
}

export interface PrintedImport { source: PrintSource; page: PrintPageData; analysis: PrintedAnalysis }

/** Ayrıştırılmış sayfa → AI analizi. Kategoriler: paneldeki manuel katalog yolları. */
export async function analyzePrintedPage(tenantId: string, source: PrintSource, page: PrintPageData, categories: { value: string; label: string }[], note?: string): Promise<PrintedAnalysis> {
  const cfg = await getActiveAiConfigForTenant(tenantId);
  if (!cfg) throw new Error("Aktif AI modeli/anahtarı tanımlı değil. Araçlar → Entegrasyonlar.");
  const raw = await generateText({ ...cfg, tenantId }, PRINTED_SYSTEM, buildPrintedPrompt(source.site, page, categories.map((c) => c.label), note), 3200, { feature: "product-content", json: true });
  return normalizePrintedAnalysis(extractJson<unknown>(raw), categories, page.title);
}

export { detectPrintSource, parsePrintPage };
