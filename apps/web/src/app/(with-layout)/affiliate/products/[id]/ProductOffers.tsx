"use client";
// Ürün detayında "Platformlar": aynı ürünün başka platformdaki karşılıkları (teklifler). Ana ürün sitede TEK inceleme sayfasıdır;
// teklifler o sayfada platform düğmesi ("Etsy'de gör", "eBay'de gör") olur. Bağlama YALNIZ kullanıcı onayıyla (öneriler yalnız liste).
// Teklif sitede ayrıca yayındaysa SİLİNMEZ — uyarı gösterilir, kaldırmak kullanıcı kararı.
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Plus, Link2, Unlink, Crown, ExternalLink, AlertTriangle, Lightbulb, CornerUpLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PLATFORM_LABEL, type AffiliateKind } from "@/lib/affiliate/platformKind";
import {
  addAffiliateOfferFromUrlAction, linkAffiliateOfferAction, unlinkAffiliateOfferAction, makeAffiliatePrimaryAction,
  getAffiliateOfferSuggestionsAction,
} from "../../actions";
import { ScrapeBadge } from "../../shared";

export interface OfferView {
  id: string; title: string; marketplace: string; kind: AffiliateKind; image: string | null; sourceUrl: string;
  link: string; linkWarning: string | null; unavailable: boolean; scrapeStatus: string; scrapeError: string | null; ownPublished: number;
}

interface Suggestion { id: string; title: string; marketplace: string; image: string | null; score: number }

/** Sitede güncellenen sayfa sayısı + hata özeti → bildirim. */
function report(r: { updated: number; failed: string[]; separatelyPublished?: number }, okMsg: string) {
  const parts = [okMsg];
  if (r.updated) parts.push(`${r.updated} sitedeki sayfa güncellendi.`);
  toast.success(parts.join(" "));
  if (r.failed.length) toast.error(`Bazı sitelerde güncellenemedi: ${r.failed.slice(0, 2).join(" · ")}`);
  if (r.separatelyPublished) toast.warning("Bu ürün sitede ayrıca kendi sayfasıyla da yayında. İsterseniz o ürünün detayından siteden kaldırın; otomatik silinmez.");
}

export function ProductOffers({ productId, kind, primary, offers, ownPublished }: {
  productId: string;
  kind: AffiliateKind;
  /** Bu ürün bir teklifse ana ürün. */
  primary: { id: string; title: string } | null;
  offers: OfferView[];
  /** Bu ürünün kendi (ayrı) yayın sayısı — teklifse uyarı için. */
  ownPublished: number;
}) {
  const router = useRouter();
  const [url, setUrl] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [sugs, setSugs] = React.useState<Suggestion[] | null>(null);

  const act = async <T,>(key: string, fn: () => Promise<{ ok: true; data?: T } | { ok: false; error: string }>, done: (d: T | undefined) => void) => {
    setBusy(key);
    try {
      const r = await fn();
      if (!r.ok) { toast.error(r.error); return; }
      done(r.data);
      router.refresh();
    } finally { setBusy(null); }
  };

  if (primary) {
    return (
      <Card className="border-violet-500/40">
        <CardContent className="space-y-3 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">Platformlar</h3>
            <Badge variant="secondary">Teklif</Badge>
          </div>
          <p className="text-sm">
            Bu ürün <Link href={`/affiliate/products/${primary.id}`} className="font-medium underline">{primary.title || "ana ürün"}</Link> ürününün
            {" "}{PLATFORM_LABEL[kind]} teklifi. Sitede ayrı sayfası olmaz; ana ürünün inceleme sayfasında platform düğmesi olarak görünür.
          </p>
          {ownPublished > 0 && (
            <p className="flex items-start gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
              Bu ürün sitede ayrıca kendi sayfasıyla da yayında ({ownPublished} site). İsterseniz yukarıdaki “Siteler” bölümünden kaldırın; otomatik silinmez.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild><Link href={`/affiliate/products/${primary.id}`}><CornerUpLeft className="size-4" /> Ana ürüne git</Link></Button>
            <Button variant="outline" size="sm" disabled={!!busy} title="İnceleme sayfasının içerik/görsel kaynağı bu ürün olur; sitedeki sayfa bu ürüne taşınır"
              onClick={() => { if (window.confirm("Bu ürün ana ürün olsun mu? Sitedeki inceleme sayfası bu ürüne taşınır ve bu ürünün görselleri/özellikleriyle güncellenir; eski ana ürün teklif olur.")) void act("primary", () => makeAffiliatePrimaryAction(productId), (d) => report(d ?? { updated: 0, failed: [] }, "Ana ürün değişti.")); }}>
              {busy === "primary" ? <Loader2 className="size-4 animate-spin" /> : <Crown className="size-4" />} Ana ürün yap
            </Button>
            <Button variant="ghost" size="sm" disabled={!!busy}
              onClick={() => { if (window.confirm("Teklif ana üründen ayrılsın mı? Ana ürünün sayfasından bu platformun düğmesi kalkar.")) void act("unlink", () => unlinkAffiliateOfferAction(productId), (d) => report(d ?? { updated: 0, failed: [] }, "Teklif ayrıldı.")); }}>
              {busy === "unlink" ? <Loader2 className="size-4 animate-spin" /> : <Unlink className="size-4" />} Ayır
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const onAdd = () => act("add", () => addAffiliateOfferFromUrlAction(productId, url.trim()), (d) => {
    setUrl("");
    if (d?.import && !d.import.ok) toast.warning(`Teklif bağlandı ama veri toplanamadı: ${d.import.error ?? "bilinmeyen hata"}`);
    report(d ?? { updated: 0, failed: [] }, "Teklif eklendi.");
  });
  const onSuggest = async () => {
    setBusy("sug");
    try {
      const r = await getAffiliateOfferSuggestionsAction(productId);
      if (!r.ok) toast.error(r.error); else setSugs(r.data ?? []);
    } finally { setBusy(null); }
  };

  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">Platformlar</h3>
          <span className="text-xs text-muted-foreground">Aynı ürün başka platformda da satılıyorsa ekleyin: sitede tek inceleme sayfası, her platform için ayrı düğme</span>
        </div>

        <ul className="divide-y rounded-md border">
          <li className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
            <Badge variant="success">Ana</Badge>
            <span className="font-medium">{PLATFORM_LABEL[kind]}</span>
            <span className="text-xs text-muted-foreground">Bu ürün — içerik, görsel ve özelliklerin kaynağı</span>
          </li>
          {offers.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              {o.image ? <img src={o.image} alt="" className="size-9 shrink-0 rounded border bg-white object-contain" loading="lazy" /> : <span className="size-9 shrink-0 rounded border bg-muted" />}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{PLATFORM_LABEL[o.kind]}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">{o.marketplace}</span>
                  {o.unavailable ? <Badge variant="secondary" className="bg-amber-500/10 text-amber-800 dark:text-amber-300">Satışta değil — düğme gizlenir</Badge> : <ScrapeBadge status={o.scrapeStatus} error={o.scrapeError} />}
                </div>
                <Link href={`/affiliate/products/${o.id}`} className="line-clamp-1 text-xs hover:underline">{o.title || "Bilgi bekleniyor"}</Link>
                {o.linkWarning && <p className="flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400"><AlertTriangle className="size-3" /> {o.linkWarning}</p>}
                {o.ownPublished > 0 && (
                  <p className="flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="size-3" /> Bu ürün sitede ayrıca kendi sayfasıyla da yayında ({o.ownPublished}); istersen
                    <Link href={`/affiliate/products/${o.id}`} className="underline">ürün detayından</Link> kaldır.
                  </p>
                )}
              </div>
              <span className="ml-auto flex items-center gap-1">
                <a href={o.link} target="_blank" rel="noopener noreferrer sponsored" title="Ortaklık bağlantısını aç" className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent"><ExternalLink className="size-4" /></a>
                <Button variant="ghost" size="sm" disabled={!!busy} title="Ana ürün yap (sitedeki sayfa bu ürüne taşınır)"
                  onClick={() => { if (window.confirm(`${PLATFORM_LABEL[o.kind]} ürünü ana ürün olsun mu? Sitedeki inceleme sayfası o ürüne taşınır ve onun görselleri/özellikleriyle güncellenir.`)) void act(`p${o.id}`, () => makeAffiliatePrimaryAction(o.id), (d) => { report(d ?? { updated: 0, failed: [] }, "Ana ürün değişti."); router.push(`/affiliate/products/${o.id}`); }); }}>
                  {busy === `p${o.id}` ? <Loader2 className="size-4 animate-spin" /> : <Crown className="size-4" />}
                </Button>
                <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" disabled={!!busy} title="Tekliften çıkar (ürün silinmez)"
                  onClick={() => { if (window.confirm("Bu teklif çıkarılsın mı? Ürün silinmez, bağımsız ürün olarak kalır.")) void act(`u${o.id}`, () => unlinkAffiliateOfferAction(o.id), (d) => report(d ?? { updated: 0, failed: [] }, "Teklif çıkarıldı.")); }}>
                  {busy === `u${o.id}` ? <Loader2 className="size-4 animate-spin" /> : <Unlink className="size-4" />}
                </Button>
              </span>
            </li>
          ))}
        </ul>

        <div className="space-y-1.5">
          <label htmlFor="offer-url" className="text-xs font-medium">Başka platformdaki karşılığını ekle</label>
          <div className="flex gap-2">
            <Input id="offer-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.etsy.com/listing/… · https://www.ebay.com/itm/… · https://www.amazon.de/dp/…" />
            <Button onClick={onAdd} disabled={!!busy || !/^https?:\/\//i.test(url.trim())}>
              {busy === "add" ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Ekle
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">Link ilgili platformdan (Etsy/eBay resmi API, Amazon) toplanır ve bu ürüne teklif olarak bağlanır; yayındaki sayfalar hemen güncellenir. Otomatik eşleştirme yapılmaz.</p>
        </div>

        <div className="space-y-2">
          <Button variant="outline" size="sm" onClick={onSuggest} disabled={!!busy}>
            {busy === "sug" ? <Loader2 className="size-4 animate-spin" /> : <Lightbulb className="size-4" />} Eklediğim ürünlerde olası eşleşmeleri göster
          </Button>
          {sugs && (sugs.length ? (
            <ul className="divide-y rounded-md border">
              {sugs.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  {s.image ? <img src={s.image} alt="" className="size-9 shrink-0 rounded border bg-white object-contain" loading="lazy" /> : <span className="size-9 shrink-0 rounded border bg-muted" />}
                  <div className="min-w-0 flex-1">
                    <Link href={`/affiliate/products/${s.id}`} className="line-clamp-1 hover:underline">{s.title}</Link>
                    <span className="font-mono text-[11px] text-muted-foreground">{s.marketplace} · benzerlik {Math.round(s.score * 100)}</span>
                  </div>
                  <Button size="sm" variant="outline" disabled={!!busy} title="Aynı ürün olduğunu doğruladıysanız bağlayın"
                    onClick={() => void act(`l${s.id}`, () => linkAffiliateOfferAction(productId, s.id), (d) => { setSugs((x) => (x ?? []).filter((y) => y.id !== s.id)); report(d ?? { updated: 0, failed: [] }, "Teklif bağlandı."); })}>
                    {busy === `l${s.id}` ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Teklif olarak bağla
                  </Button>
                </li>
              ))}
            </ul>
          ) : <p className="text-xs text-muted-foreground">Başka platformda benzer ürün bulunamadı.</p>)}
          {sugs && sugs.length > 0 && <p className="text-[11px] text-muted-foreground">Öneriler başlık, marka ve model numarası benzerliğine göre; bağlamadan önce aynı ürün (renk/boyut/adet) olduğundan emin olun.</p>}
        </div>
      </CardContent>
    </Card>
  );
}
