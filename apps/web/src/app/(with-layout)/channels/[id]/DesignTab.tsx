"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, CheckCircle2, AlertTriangle, Palette, RefreshCw, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BRAND_PALETTES, TEMPLATE_STYLES, type BrandKit } from "@/lib/brandKits";
import { VELOCITY_PLUGIN_VERSION } from "@/lib/storefront/theme";
import { DEFAULT_CARD, type StoreCard } from "@/lib/storefront/types";
import { getDesignInfo, saveBrandKit } from "./actions";

interface Plugin { installed: boolean; version?: string; wcActive?: boolean; elementor?: boolean; elementorPro?: boolean; theme?: string }

/** Basit sürüm karşılaştırması (semver benzeri). <0: a eski, 0: eşit, >0: a yeni. */
function cmpVer(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

export function DesignTab({ channelId }: { channelId: string }) {
  const [loading, setLoading] = React.useState(true);
  const [plugin, setPlugin] = React.useState<Plugin | null>(null);
  const [kit, setKit] = React.useState<BrandKit>({});
  const [card, setCard] = React.useState<StoreCard>(DEFAULT_CARD);
  const [saving, setSaving] = React.useState(false);
  const [rechecking, setRechecking] = React.useState(false);

  const load = React.useCallback((first = false) => {
    if (!first) setRechecking(true);
    getDesignInfo(channelId).then((r) => {
      if (r.ok) { setPlugin(r.plugin ?? { installed: false }); if (first) { setKit(r.brandKit ?? {}); setCard(r.card ?? DEFAULT_CARD); } }
      else toast.error(r.error ?? "Yüklenemedi");
    }).catch(() => {}).finally(() => { setLoading(false); setRechecking(false); });
  }, [channelId]);
  React.useEffect(() => { load(true); }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      const r = await saveBrandKit(channelId, kit, card);
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      toast.success(r.pushed ? "Tasarım kaydedildi ve siteye uygulandı." : "Kaydedildi (siteye push edilemedi — eklenti/kimlik).");
    } catch { toast.error("Kaydetme hatası"); }
    finally { setSaving(false); }
  };
  const uCard = (patch: Partial<StoreCard>) => setCard((c) => ({ ...c, ...patch }));

  if (loading) return <div className="flex items-center gap-2 py-8 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>;

  const selected = kit.kitId ?? BRAND_PALETTES[0].id;
  const latest = VELOCITY_PLUGIN_VERSION;
  const outdated = !!(plugin?.installed && plugin.version && cmpVer(plugin.version, latest) < 0);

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

      {/* Eklenti indirme — pivoxml sunucusundan HER ZAMAN en güncel sürüm (velocityPluginZipUrl ile aynı yol). */}
      <Card className={outdated ? "border-primary/40 bg-primary/5" : undefined}>
        <CardContent className="flex flex-wrap items-center gap-3 py-3 text-sm">
          <Download className="size-5 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <div className="font-medium">Velocity Storefront eklentisi — en güncel: v{latest}</div>
            <div className="text-xs text-muted-foreground">
              {plugin?.installed
                ? outdated
                  ? `Sitede v${plugin.version} kurulu — yeni sürüm mevcut, indirip güncelleyin.`
                  : `Sitede güncel sürüm kurulu (v${plugin.version}).`
                : "Zip'i indirip WordPress → Eklentiler → Yeni Ekle → Eklenti Yükle ile kurun."}
            </div>
          </div>
          <Button asChild variant={outdated || !plugin?.installed ? "default" : "outline"} size="sm" className="ml-auto">
            <a href={`/wp/velocity-storefront-${latest}.zip`} download>
              <Download className="size-4" /> Eklentiyi indir (v{latest})
            </a>
          </Button>
        </CardContent>
      </Card>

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

      {/* Ürün Kartı Tasarımı + canlı önizleme */}
      <div className="space-y-3 border-t pt-4">
        <Label className="flex items-center gap-1.5"><Palette className="size-4" /> Ürün Kartı Tasarımı</Label>
        <div className="grid gap-4 md:grid-cols-[1fr_auto]">
          <div className="space-y-3">
            <div className="space-y-1.5">
              <span className="text-xs text-muted-foreground">Kart stili</span>
              <div className="flex flex-wrap gap-2">
                {([["bordered", "Çerçeveli"], ["shadow", "Gölgeli"], ["minimal", "Sade"], ["boxed", "Kutulu"]] as const).map(([v, l]) => (
                  <Button key={v} type="button" size="sm" variant={card.preset === v ? "default" : "outline"} onClick={() => uCard({ preset: v })}>{l}</Button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="text-xs text-muted-foreground">Metin hizası</span>
              <div className="flex flex-wrap gap-2">
                {([["left", "Sol"], ["center", "Orta"], ["right", "Sağ"]] as const).map(([v, l]) => (
                  <Button key={v} type="button" size="sm" variant={card.align === v ? "default" : "outline"} onClick={() => uCard({ align: v })}>{l}</Button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="text-xs text-muted-foreground">Görsel</span>
              <div className="flex flex-wrap gap-2">
                {([["contain", "İçe sığdır"], ["cover", "Doldur (kırpar)"]] as const).map(([v, l]) => (
                  <Button key={v} type="button" size="sm" variant={card.imageFit === v ? "default" : "outline"} onClick={() => uCard({ imageFit: v })}>{l}</Button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="text-xs text-muted-foreground">Sepete ekle butonu</span>
              <div className="flex flex-wrap gap-2">
                {([["always", "Hep görünür"], ["hover", "Hover'da"]] as const).map(([v, l]) => (
                  <Button key={v} type="button" size="sm" variant={card.button === v ? "default" : "outline"} onClick={() => uCard({ button: v })}>{l}</Button>
                ))}
              </div>
            </div>
          </div>
          <CardPreview card={card} accent={kit.accent || BRAND_PALETTES.find((p) => p.id === selected)?.accent || "#b0885f"} />
        </div>
        <p className="text-xs text-muted-foreground">Bu ayar tüm ürün kartlarına (kategori, arama, ana sayfa vitrinleri) uygulanır. Önizleme kaydetmeden değişikliği gösterir.</p>
      </div>

      <div className="flex justify-end border-t pt-4">
        <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Palette className="size-4" />} Kaydet ve Siteye Uygula</Button>
      </div>
    </div>
  );
}

/** Ürün kartı canlı önizlemesi — kart ayarları + vurgu rengiyle (temayla aynı preset mantığı). */
function CardPreview({ card, accent }: { card: StoreCard; accent: string }) {
  const CP: Record<StoreCard["preset"], React.CSSProperties> = {
    bordered: { background: "#fff", border: "1px solid #e9ebee", boxShadow: "none", borderRadius: 12, padding: 14 },
    shadow: { background: "#fff", border: "1px solid transparent", boxShadow: "0 8px 24px rgba(0,0,0,.08)", borderRadius: 12, padding: 14 },
    minimal: { background: "transparent", border: "1px solid transparent", boxShadow: "none", borderRadius: 8, padding: 8 },
    boxed: { background: "#f5f6f7", border: "1px solid transparent", boxShadow: "none", borderRadius: 12, padding: 14 },
  };
  const btnMargin = card.align === "center" ? "0 auto" : card.align === "right" ? "0 0 0 auto" : "0";
  return (
    <div className="flex flex-col items-center gap-1">
      <div style={{ ...CP[card.preset], width: 180, textAlign: card.align }}>
        <div style={{ aspectRatio: "1 / 1", background: "#eef0f2", borderRadius: 8, overflow: "hidden", marginBottom: 8, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <span style={{ fontSize: 10, color: "#9aa0a6" }}>{card.imageFit === "cover" ? "görsel: doldur" : "görsel: içe sığdır"}</span>
        </div>
        <div style={{ fontSize: 12.5, fontWeight: 600, color: "#1f2328", lineHeight: 1.3 }}>Örnek Ürün Adı</div>
        <div style={{ fontSize: 15, fontWeight: 700, color: accent, marginTop: 2 }}>₺199,90</div>
        <button type="button" style={{ display: "block", margin: btnMargin, marginTop: 8, background: accent, color: "#fff", border: 0, borderRadius: 8, padding: "6px 14px", fontSize: 12, fontWeight: 600, cursor: "default", opacity: card.button === "hover" ? 0.45 : 1 }}>Sepete Ekle</button>
      </div>
      <span className="text-[11px] text-muted-foreground">{card.button === "hover" ? "(buton hover'da belirir)" : "önizleme"}</span>
    </div>
  );
}
