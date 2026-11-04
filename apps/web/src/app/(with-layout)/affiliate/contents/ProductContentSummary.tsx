"use client";
// Bir ürünün içerik/video ÖZETİ (salt okunur): ürün sayfası içeriği + YouTube senaryosu (dil başına), ürünün geçtiği blog yazıları
// (tür, kelime, site durumu, video) ve AI video üretimleri. Ürün detayında ve İçerikler > Ürün içerikleri sayfasında kullanılır.
// ÜRETİM BURADA YOK: "Bu ürün için içerik üret" Yeni Üret sihirbazını ürün seçili açar (sessionStorage `affiliate:newContent:ids`).
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Sparkles, Video, SquarePlay, PenLine, ExternalLink, ArrowRight, Info } from "lucide-react";
import type { AffiliateArticleBrief } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { CONTENT_LANGS } from "@/lib/affiliate/content";
import { ARTICLE_KIND_LABEL } from "@/lib/affiliate/articles";
import { NEW_CONTENT_HANDOFF_KEY } from "../gridKit";

export interface ProductContentBrief { id: string; kind: string; lang: string; edited: boolean; words: number; updatedAt: string }
export interface ProductVideoBrief { id: string; status: string; title: string; createdAt: string; published: boolean; durationSec: number | null }

const langLabel = (c: string) => CONTENT_LANGS.find((l) => l.code === c)?.label ?? c.toUpperCase();
export const VIDEO_STATUS: Record<string, { label: string; cls: string }> = {
  script: { label: "Senaryo hazır", cls: "bg-muted text-muted-foreground" },
  queued: { label: "Sırada", cls: "bg-sky-500/10 text-sky-800 dark:text-sky-300" },
  rendering: { label: "Üretiliyor", cls: "bg-sky-500/10 text-sky-800 dark:text-sky-300" },
  done: { label: "Video hazır", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  failed: { label: "Video hatası", cls: "bg-red-500/10 text-red-700 dark:text-red-400" },
  cancelled: { label: "İptal", cls: "bg-muted text-muted-foreground" },
};
const SITE_CLS: Record<string, string> = {
  published: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", draft: "bg-amber-500/10 text-amber-800", error: "bg-red-500/10 text-red-700 dark:text-red-400",
};
const fmt = (iso: string) => { try { return new Date(iso).toLocaleDateString("tr-TR"); } catch { return ""; } };

/** Yeni Üret'i bu ürün(ler) seçili açar. */
export function useGenerateFor() {
  const router = useRouter();
  return (ids: string[]) => {
    try { sessionStorage.setItem(NEW_CONTENT_HANDOFF_KEY, JSON.stringify(ids)); } catch { /* yok say */ }
    router.push("/affiliate/contents/new?secim=1");
  };
}

export function ProductContentSummary({ productId, isOffer, ready, contents, articles, videos, showManageLink = true }: {
  productId: string; isOffer: boolean; ready: boolean;
  contents: ProductContentBrief[]; articles: AffiliateArticleBrief[]; videos: ProductVideoBrief[];
  /** Ürün detayında "İçerikler'de yönet" bağlantısı (İçerikler sayfasının kendisinde gizli). */
  showManageLink?: boolean;
}) {
  const generateFor = useGenerateFor();
  const manage = `/affiliate/contents/product/${productId}`;
  const empty = !contents.length && !articles.length && !videos.length;
  return (
    <Card id="icerikler">
      <CardContent className="space-y-4 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><FileText className="size-4" /> İçerikler ve videolar</h3>
          <span className="text-xs text-muted-foreground">Üretim ve düzenleme <strong>Affiliate &gt; İçerikler</strong>&apos;de yapılır; burası özet.</span>
          <div className="ml-auto flex flex-wrap gap-2">
            {showManageLink && <Button size="sm" variant="outline" asChild><Link href={manage}>İçerikler&apos;de yönet <ArrowRight className="size-4" /></Link></Button>}
            <Button size="sm" disabled={isOffer || !ready} onClick={() => generateFor([productId])}><Sparkles className="size-4" /> Bu ürün için içerik üret</Button>
          </div>
        </div>
        {isOffer && <p className="flex gap-2 text-xs text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" /> Bu ürün başka bir ürünün teklifi; içerik ve video ana ürün için üretilir.</p>}
        {!ready && !isOffer && <p className="flex gap-2 text-xs text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" /> Ürün bilgisi henüz toplanmadı; önce “Yeniden topla”.</p>}
        {empty && ready && !isOffer && <p className="text-sm text-muted-foreground">Bu ürün için henüz içerik ya da video yok. “Bu ürün için içerik üret” blog yazısı, ürün sayfası içeriği, YouTube senaryosu ve AI video için sihirbazı açar.</p>}

        {articles.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Blog yazıları ({articles.length})</p>
            <ul className="divide-y rounded-md border">
              {articles.map((a) => {
                const vs = a.videoStatus ? VIDEO_STATUS[a.videoStatus] : null;
                return (
                  <li key={a.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                    <Badge variant="secondary" className="whitespace-nowrap">{ARTICLE_KIND_LABEL[a.kind] ?? a.kind}</Badge>
                    <Link href={`/affiliate/contents/articles/${a.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline" title={a.title}>{a.title || "(başlıksız)"}</Link>
                    <span className="text-xs text-muted-foreground">{langLabel(a.lang)}{a.wordCount ? ` · ${a.wordCount.toLocaleString("tr-TR")} kelime` : ""}{a.productCount > 1 ? ` · ${a.productCount} ürün` : ""} · {fmt(a.updatedAt)}</span>
                    {a.edited && <PenLine className="size-3.5 text-muted-foreground" aria-label="Elle düzenlendi" />}
                    {a.hasYoutube && <SquarePlay className="size-4 text-red-600" aria-label="YouTube senaryosu var" />}
                    {vs && <span className={`rounded px-1.5 py-0.5 text-[11px] ${vs.cls}`}><Video className="mr-1 inline size-3" />{vs.label}</span>}
                    {a.sites.map((s) => (
                      <span key={s.channelId} className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] ${SITE_CLS[s.status] ?? "bg-muted"}`}>
                        {s.name}{s.status === "draft" ? " · taslak" : s.status === "error" ? " · hata" : ""}
                        {s.link && s.status !== "error" && <a href={s.link} target="_blank" rel="noopener noreferrer" aria-label="Sitede aç"><ExternalLink className="size-3" /></a>}
                      </span>
                    ))}
                    {!a.sites.length && <span className="text-[11px] text-muted-foreground">Sitede değil</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {contents.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Ürün içerikleri</p>
            <ul className="divide-y rounded-md border">
              {contents.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                  <Badge variant="outline" className="whitespace-nowrap">{ARTICLE_KIND_LABEL[c.kind] ?? c.kind}</Badge>
                  <Link href={`${manage}?tur=${c.kind}&dil=${c.lang}`} className="flex-1 hover:underline">{langLabel(c.lang)}</Link>
                  <span className="text-xs text-muted-foreground">{c.words ? `${c.words.toLocaleString("tr-TR")} kelime · ` : ""}{c.edited ? "elle düzenlendi · " : ""}{fmt(c.updatedAt)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {videos.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">AI videolar ({videos.length})</p>
            <ul className="divide-y rounded-md border">
              {videos.map((v) => {
                const st = VIDEO_STATUS[v.status] ?? VIDEO_STATUS.script;
                return (
                  <li key={v.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                    <span className={`rounded px-1.5 py-0.5 text-[11px] ${st.cls}`}>{st.label}</span>
                    <Link href={`${manage}#video`} className="min-w-0 flex-1 truncate hover:underline">{v.title || "Başlıksız video"}</Link>
                    <span className="text-xs text-muted-foreground">{v.durationSec ? `${Math.round(v.durationSec)} sn · ` : ""}{v.published ? "ürün sayfasında · " : ""}{fmt(v.createdAt)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
