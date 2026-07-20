"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, CheckCircle2, AlertTriangle, Palette, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BRAND_PALETTES, TEMPLATE_STYLES, type BrandKit } from "@/lib/brandKits";
import { getDesignInfo, saveBrandKit } from "./actions";

interface Plugin { installed: boolean; version?: string; wcActive?: boolean; elementor?: boolean; elementorPro?: boolean; theme?: string }

export function DesignTab({ channelId }: { channelId: string }) {
  const [loading, setLoading] = React.useState(true);
  const [plugin, setPlugin] = React.useState<Plugin | null>(null);
  const [kit, setKit] = React.useState<BrandKit>({});
  const [saving, setSaving] = React.useState(false);
  const [rechecking, setRechecking] = React.useState(false);

  const load = React.useCallback((first = false) => {
    if (!first) setRechecking(true);
    getDesignInfo(channelId).then((r) => {
      if (r.ok) { setPlugin(r.plugin ?? { installed: false }); if (first) setKit(r.brandKit ?? {}); }
      else toast.error(r.error ?? "Yüklenemedi");
    }).catch(() => {}).finally(() => { setLoading(false); setRechecking(false); });
  }, [channelId]);
  React.useEffect(() => { load(true); }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      const r = await saveBrandKit(channelId, kit);
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      toast.success(r.pushed ? "Marka kiti kaydedildi ve siteye uygulandı." : "Kaydedildi (siteye push edilemedi — eklenti/kimlik).");
    } catch { toast.error("Kaydetme hatası"); }
    finally { setSaving(false); }
  };

  if (loading) return <div className="flex items-center gap-2 py-8 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>;

  const selected = kit.kitId ?? BRAND_PALETTES[0].id;

  return (
    <div className="space-y-5">
      {/* Eklenti tespiti */}
      {plugin?.installed ? (
        <Card className="border-emerald-500/30 bg-emerald-500/5">
          <CardContent className="flex flex-wrap items-center gap-3 py-3 text-sm">
            <CheckCircle2 className="size-5 text-emerald-600" />
            <span className="font-medium">Velocity eklentisi kurulu (v{plugin.version})</span>
            {plugin.wcActive && <Badge variant="secondary">WooCommerce</Badge>}
            {plugin.elementorPro ? <Badge variant="secondary">Elementor Pro</Badge> : plugin.elementor && <Badge variant="secondary">Elementor</Badge>}
            {plugin.theme && <Badge variant="outline">tema: {plugin.theme}</Badge>}
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => load(false)} disabled={rechecking}>
              {rechecking ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yeniden kontrol
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardContent className="flex flex-wrap items-center gap-3 py-3 text-sm">
            <AlertTriangle className="size-5 text-amber-600" />
            <span>Bu sitede <strong>Velocity Storefront</strong> eklentisi bulunamadı. Marka kiti + adet-paketi özellikleri için eklentiyi kurun (velocity-storefront zip).</span>
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => load(false)} disabled={rechecking}>
              {rechecking ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yeniden kontrol
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Palet seçimi */}
      <div className="space-y-2">
        <Label className="flex items-center gap-1.5"><Palette className="size-4" /> Renk Paleti</Label>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {BRAND_PALETTES.map((p) => {
            const active = selected === p.id;
            return (
              <button key={p.id} type="button" onClick={() => setKit((k) => ({ ...k, kitId: p.id, accent: undefined, primary: undefined, bg: undefined, text: undefined }))}
                className={`flex items-center gap-3 rounded-lg border-2 p-3 text-left transition ${active ? "border-primary" : "border-transparent bg-muted/40 hover:bg-muted"}`}>
                <span className="flex -space-x-1">
                  {[p.accent, p.primary, p.bg].map((c, i) => <span key={i} className="size-6 rounded-full border" style={{ background: c }} />)}
                </span>
                <span className="text-sm font-medium">{p.name}</span>
                {active && <CheckCircle2 className="ml-auto size-4 text-primary" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Özel vurgu rengi */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Vurgu Rengi (özel — paleti ezer)</Label>
          <div className="flex items-center gap-2">
            <input type="color" value={kit.accent || BRAND_PALETTES.find((p) => p.id === selected)?.accent || "#b0885f"} onChange={(e) => setKit((k) => ({ ...k, accent: e.target.value }))} className="h-9 w-12 cursor-pointer rounded border" />
            <Input value={kit.accent ?? ""} onChange={(e) => setKit((k) => ({ ...k, accent: e.target.value }))} placeholder="#b0885f (boş = palet)" className="font-mono text-xs" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Şablon Stili</Label>
          <div className="flex flex-wrap gap-2">
            {TEMPLATE_STYLES.map((t) => (
              <Button key={t.id} type="button" size="sm" variant={kit.template === t.id ? "default" : "outline"} title={t.hint} onClick={() => setKit((k) => ({ ...k, template: t.id }))}>{t.name}</Button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex justify-end border-t pt-4">
        <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Palette className="size-4" />} Kaydet ve Siteye Uygula</Button>
      </div>
    </div>
  );
}
