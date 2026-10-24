"use client";
// Rakip site profili (ürün keşfi özeti): sitemap/ürün sayfası sayısı, lastmod güvenilirliği + izleme, robots.txt'te AI botlarına
// izinler, llms.txt'te rakibin AI'a öne çıkardığı sayfalar (bizde de olanlar işaretli).
import React from "react";
import { Bot, CheckCircle2, ExternalLink, FileText, MinusCircle, XCircle } from "lucide-react";
import type { ScrapeTargetRow } from "@velocity/db";
import { Pill, ago } from "./ui";

export interface DiscoverySummary {
  state?: string; phase?: string; at?: string; error?: string | null;
  sitemaps?: string[]; sitemapCount?: number; urlCount?: number; productUrlCount?: number; products?: number;
  suggestions?: number; strong?: number; verified?: number; pendingVerify?: number; dropped?: number;
  lastmod?: { coverage: number; reliable: boolean };
  watch?: { at: string; tracked: number; withLastmod: number; changed: number };
  robots?: { found: boolean; aiBots: Record<string, { access: "allowed" | "blocked" | "partial"; explicit: boolean }> };
  llms?: { found: boolean; files: string[]; urlCount: number; items: { url: string; title: string; ours: boolean }[] };
  [k: string]: unknown;
}
export const discoveryOf = (t: ScrapeTargetRow) => (t.discovery ?? {}) as DiscoverySummary;

const BOT_OWNER: Record<string, string> = {
  GPTBot: "OpenAI (eğitim)", "OAI-SearchBot": "ChatGPT arama", "ChatGPT-User": "ChatGPT (kullanıcı isteği)", ClaudeBot: "Anthropic (eğitim)",
  "Claude-Web": "Claude (web)", "anthropic-ai": "Anthropic", PerplexityBot: "Perplexity", "Google-Extended": "Google Gemini",
  "Applebot-Extended": "Apple Intelligence", "Meta-ExternalAgent": "Meta AI", CCBot: "Common Crawl", Bytespider: "ByteDance",
};

export function DiscoveryProfile({ target }: { target: ScrapeTargetRow }) {
  const d = discoveryOf(target);
  if (!d.at) return <p className="py-8 text-center text-sm text-muted-foreground">Henüz keşif yapılmadı. Karttaki “Ürünleri bul” ile başlatın.</p>;
  const bots = Object.entries(d.robots?.aiBots ?? {});
  const blocked = bots.filter(([, b]) => b.access === "blocked").length;
  const items = d.llms?.items ?? [];
  return (
    <div className="space-y-4 text-sm">
      <div className="grid gap-2 sm:grid-cols-4">
        <Box label="Ürün sayfası" value={(d.productUrlCount ?? 0).toLocaleString("tr-TR")} sub={`${(d.urlCount ?? 0).toLocaleString("tr-TR")} URL · ${d.sitemapCount ?? 0} sitemap`} />
        <Box label="Öneri" value={String(d.suggestions ?? 0)} sub={`${d.strong ?? 0} güçlü · ${d.verified ?? 0} doğrulandı${d.pendingVerify ? ` · ${d.pendingVerify} sırada` : ""}`} />
        <Box label="Güncelleme zamanı" value={d.lastmod?.reliable ? "Güvenilir" : "Güvenilmez"} sub={`URL'lerin %${Math.round((d.lastmod?.coverage ?? 0) * 100)}'inde var`} tone={d.lastmod?.reliable ? "good" : "warn"} />
        <Box label="AI öncelikli" value={String(d.llms?.urlCount ?? 0)} sub={d.llms?.found ? (d.llms.files ?? []).join(", ") : "llms.txt yok"} />
      </div>
      {!d.lastmod?.reliable && <p className="rounded-md bg-[var(--sev-warning-soft)] px-3 py-2 text-xs text-[var(--sev-warning-fg)]">Bu site sitemap'te güncelleme zamanını ya hiç vermiyor ya da tüm ürünlere aynı zamanı basıyor. Değişiklik izleme burada fiyat değişimini yakalayamaz; normal çekim takvimi geçerli.</p>}
      {d.watch && <p className="text-xs text-muted-foreground">Son izleme {ago(d.watch.at)}: {d.watch.tracked} takipli ürünün {d.watch.withLastmod}'inde zaman bilgisi var; {d.watch.changed} ürün değişmiş görünüp hemen yeniden çekildi.</p>}

      <section className="space-y-2">
        <h4 className="flex items-center gap-1.5 font-semibold"><Bot className="size-4" /> robots.txt — AI botlarına izin {d.robots?.found ? "" : <span className="font-normal text-muted-foreground">(robots.txt yok — hepsi serbest)</span>}</h4>
        <p className="text-xs text-muted-foreground">{blocked ? `${blocked} AI botunu engelliyor.` : "Hiçbir AI botunu engellemiyor."} Engellenen asistanlar (ör. ChatGPT, Perplexity) bu sitenin ürünlerini yanıtlarında önermekte zorlanır.</p>
        <div className="grid gap-1 sm:grid-cols-2">
          {bots.map(([bot, b]) => (
            <div key={bot} className="flex items-center justify-between gap-2 rounded-md border px-2 py-1 text-xs">
              <span className="min-w-0 truncate"><b>{bot}</b> <span className="text-muted-foreground">· {BOT_OWNER[bot] ?? ""}</span></span>
              {b.access === "allowed" ? <Pill tone="success"><CheckCircle2 className="size-3" /> İzinli</Pill>
                : b.access === "blocked" ? <Pill tone="critical"><XCircle className="size-3" /> Engelli</Pill>
                : <Pill tone="warning"><MinusCircle className="size-3" /> Kısmi</Pill>}
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h4 className="flex items-center gap-1.5 font-semibold"><FileText className="size-4" /> llms.txt — rakibin AI'a öne çıkardığı sayfalar</h4>
        {!d.llms?.found ? <p className="text-xs text-muted-foreground">Bu sitede llms.txt yok; rakip AI asistanlarına özel bir sayfa listesi sunmuyor.</p> : (
          <>
            <p className="text-xs text-muted-foreground">{items.filter((x) => x.ours).length} tanesi sizin ürünlerinizle eşleşti — bunlar öneriler listesinde “AI öncelikli” işaretiyle önde gelir.</p>
            <div className="max-h-72 divide-y overflow-y-auto rounded-md border">
              {items.map((x) => (
                <a key={x.url} href={x.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-2 py-1.5 text-xs hover:bg-muted/50">
                  <span className="min-w-0 flex-1 truncate">{x.title}</span>
                  {x.ours && <Pill tone="success">Sende de var</Pill>}
                  <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" />
                </a>
              ))}
            </div>
          </>
        )}
      </section>
      {d.sitemaps?.length ? <p className="break-all text-[11px] text-muted-foreground">Okunan sitemap'ler: {d.sitemaps.slice(0, 6).join(" · ")}{d.sitemaps.length > 6 ? ` +${d.sitemaps.length - 6}` : ""}</p> : null}
    </div>
  );
}

function Box({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "warn" }) {
  return (
    <div className="rounded-lg border p-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`font-semibold tabular-nums ${tone === "good" ? "text-[var(--sev-success)]" : tone === "warn" ? "text-[var(--sev-warning-fg)]" : ""}`}>{value}</div>
      {sub && <div className="truncate text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}
