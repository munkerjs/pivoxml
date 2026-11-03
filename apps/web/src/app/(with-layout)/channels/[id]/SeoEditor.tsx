"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Sparkles, Save, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { getSeo, saveSeo, generateSeo, type SeoFields, type SeoObjType } from "./seoActions";

const EMPTY: SeoFields = { title: "", description: "", focus: "", noindex: false, ogTitle: "", ogDescription: "" };

/**
 * Bir WP nesnesinin (sayfa=post / kategori-marka=term) SEO meta düzenleyicisi. Rank Math / SeoPress'e
 * eklenti ucundan yazar. "AI ile Üret" ile meta başlık/açıklama/odak + OG doldurur.
 * Kendi kaydını yönetir (nesnenin ad/açıklama kaydından bağımsız).
 */
/** Penceredeki SEO alanlarının anlık durumu (üstteki "AI ile hepsini doldur" için). ready = yüklendi + SEO eklentisi var. */
export interface SeoSnapshot { seo: SeoFields; ready: boolean }

/**
 * fill: dışarıdan (ör. "AI ile hepsini doldur") gelen alan yaması; nonce değişince alanlara yazılır (kaydetmez).
 * Bileşen açıldığında elde olan nonce uygulanmaz (önceki pencerenin yaması yeni nesneye taşınmasın).
 * onValues: alanlar her değiştiğinde anlık durum.
 */
export function SeoEditor({ channelId, type, id, name, kind, fill, onValues }: {
  channelId: string; type: SeoObjType; id: number; name: string; kind: "page" | "category" | "brand";
  fill?: { patch: Partial<SeoFields>; nonce: number }; onValues?: (s: SeoSnapshot) => void;
}) {
  const [loading, setLoading] = React.useState(true);
  const [seo, setSeo] = React.useState<SeoFields>(EMPTY);
  const [plugin, setPlugin] = React.useState<string>("");
  const [loadErr, setLoadErr] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [gen, setGen] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    setLoading(true);
    getSeo(channelId, type, id).then((r) => {
      if (!alive) return;
      // Yükleme HATASI (ağ / eski eklenti) ile "SEO eklentisi yok" durumunu AYIR — farklı çözümler.
      if (r.ok) { setSeo(r.seo ?? EMPTY); setPlugin(r.plugin ?? ""); setLoadErr(""); }
      else setLoadErr(r.error ?? "SEO yüklenemedi");
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [channelId, type, id]);

  const disabled = plugin === "" || !!loadErr;

  const onValuesRef = React.useRef(onValues);
  onValuesRef.current = onValues;
  React.useEffect(() => { onValuesRef.current?.({ seo, ready: !loading && !disabled }); }, [seo, loading, disabled]);

  const seenFill = React.useRef(fill?.nonce);
  React.useEffect(() => {
    if (!fill || fill.nonce === seenFill.current) return;
    seenFill.current = fill.nonce;
    const patch = Object.fromEntries(Object.entries(fill.patch).filter(([, v]) => v !== undefined)) as Partial<SeoFields>;
    setSeo((s) => ({ ...s, ...patch }));
  }, [fill]);

  const u = (patch: Partial<SeoFields>) => setSeo((s) => ({ ...s, ...patch }));

  const onGenerate = async () => {
    setGen(true);
    try {
      const r = await generateSeo(channelId, { kind, name });
      if (!r.ok || !r.seo) { toast.error(r.error ?? "AI üretemedi"); return; }
      u({ title: r.seo.title, description: r.seo.description, focus: r.seo.focus, ogTitle: r.seo.ogTitle, ogDescription: r.seo.ogDescription });
      toast.success("AI SEO alanlarını üretti — kaydetmeyi unutma.");
    } catch { toast.error("AI hatası"); }
    finally { setGen(false); }
  };

  const onSave = async () => {
    setSaving(true);
    try {
      const r = await saveSeo(channelId, type, id, seo);
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      toast.success("SEO kaydedildi ve siteye uygulandı.");
    } catch { toast.error("Kaydetme hatası"); }
    finally { setSaving(false); }
  };

  if (loading) return <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> SEO yükleniyor…</div>;

  return (
    <div className="space-y-3">
      {loadErr ? (
        <div className="flex items-start gap-2 rounded-md border border-red-500/40 bg-red-500/5 p-2.5 text-xs">
          <AlertTriangle className="size-4 shrink-0 text-red-600" />
          <span>{loadErr}</span>
        </div>
      ) : plugin === "" ? (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-2.5 text-xs">
          <AlertTriangle className="size-4 shrink-0 text-amber-600" />
          <span>Bu sitede desteklenen bir SEO eklentisi (Rank Math / SeoPress) bulunamadı. SEO alanları yazılamaz — <strong>Site → İzinler</strong>'den SEO eklentisi seçin/kurun.</span>
        </div>
      ) : null}
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-muted-foreground">SEO {plugin ? `· ${plugin === "rankmath" ? "Rank Math" : "SeoPress"}` : ""}</span>
        <Button type="button" variant="outline" size="sm" onClick={onGenerate} disabled={gen || !name.trim() || disabled}>
          {gen ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} AI ile Üret
        </Button>
      </div>

      <div className="space-y-1">
        <Label className="text-xs">Meta Başlık <span className="text-muted-foreground">({seo.title.length}/60)</span></Label>
        <Input value={seo.title} onChange={(e) => u({ title: e.target.value })} maxLength={70} placeholder="Arama sonucunda görünen başlık" className="h-9 text-sm" />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Meta Açıklama <span className="text-muted-foreground">({seo.description.length}/155)</span></Label>
        <textarea value={seo.description} onChange={(e) => u({ description: e.target.value })} rows={2} maxLength={200} placeholder="Arama sonucundaki kısa açıklama" className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label className="text-xs">Odak Anahtar Kelime</Label>
          <Input value={seo.focus} onChange={(e) => u({ focus: e.target.value })} placeholder="ör. ahşap kalem" className="h-9 text-sm" />
        </div>
        <label className="flex items-center gap-2 self-end pb-1.5 text-sm">
          <Switch checked={seo.noindex} onCheckedChange={(v) => u({ noindex: v })} /> Aramada gizle (noindex)
        </label>
      </div>
      <details className="rounded-md border border-input/60">
        <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-muted-foreground">Sosyal paylaşım (Open Graph)</summary>
        <div className="space-y-3 border-t p-3">
          <div className="space-y-1">
            <Label className="text-xs">OG Başlık</Label>
            <Input value={seo.ogTitle} onChange={(e) => u({ ogTitle: e.target.value })} placeholder="Boş = meta başlık" className="h-9 text-sm" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">OG Açıklama</Label>
            <textarea value={seo.ogDescription} onChange={(e) => u({ ogDescription: e.target.value })} rows={2} placeholder="Boş = meta açıklama" className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
          </div>
        </div>
      </details>

      <div className="flex justify-end">
        <Button type="button" size="sm" onClick={onSave} disabled={saving || disabled}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} SEO'yu Kaydet
        </Button>
      </div>
    </div>
  );
}
