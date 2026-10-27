"use client";
// Platform feed'i düzenleyici: Genel durum + Filtreler + Kurallar (XML Kuralları gibi koşul→eylem) + Ayarlar + Önizleme.
// Tüm değişiklikler taslakta tutulur; "Kaydet" ile yazılır, "Önizle" taslağı kaydetmeden aynada dener.
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowDown, ArrowUp, Copy, Eye, KeyRound, Loader2, Play, Plus, RefreshCw, Save, Trash2, Zap,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { InfoTip } from "@/components/ui/InfoTip";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { confirmDialog } from "@/lib/confirm";
import { copyToClipboard } from "@/lib/clipboard";
import {
  FEED_ACTIONS, FEED_FIELDS, FEED_OPERATORS, FEED_SET_TARGETS, FILTER_REASONS, REFRESH_OPTIONS, platformFile, platformLabel,
  type FeedCondition, type FeedFilters, type FeedRule, type FeedSettings,
} from "@/lib/siteFeeds/platform";
import {
  savePlatformFeedAction, previewPlatformFeedAction, runPlatformFeedAction, regeneratePlatformFeedTokenAction, getSiteFacetsAction, ruleStatsAction,
  type PreviewResult,
} from "../actions";
import { registerFeedWebhooksAction } from "../../../channels/[id]/feedActions";
import { ChangeLog } from "./ChangeLog";
import { AccessLog } from "./AccessLog";
import { RuleMatchesModal } from "./RuleMatchesModal";

interface FeedProp {
  id: string; name: string; platform: string; enabled: boolean; token: string; channelId: string; channelName: string;
  settings: FeedSettings; filters: FeedFilters; rules: FeedRule[];
  generatedAt: string | null; error: string | null; items: number; skipped: Record<string, number>; bytes: number;
}
interface MirrorProp { productCount: number; fullSyncedAt: string | null; incrementalSyncedAt: string | null; syncError: string | null; webhooksAt: string | null }

const when = (v: string | null) => (v ? new Date(v).toLocaleString("tr-TR") : "—");
const mb = (n: number) => (n ? `${(n / 1024 / 1024).toFixed(2)} MB` : "—");
const sel = "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";
const numIn = (v: string): number | null => (v.trim() === "" ? null : Number.isFinite(Number(v.replace(",", "."))) ? Number(v.replace(",", ".")) : null);
const noValueOps = new Set(["empty", "not_empty"]);
const rid = () => Math.random().toString(36).slice(2, 10);

/** Hazır kural kalıpları (tek tıkla eklenir, sonra düzenlenebilir). */
const RULE_PRESETS: { label: string; rule: Omit<FeedRule, "id"> }[] = [
  { label: "Stoğu 5'ten az olanları ekleme", rule: { name: "Düşük stok", enabled: true, logic: "and", conditions: [{ field: "stock", operator: "lt", value: "5" }], action: { type: "skip", value: "" } } },
  { label: "Başlığı “Marka + Ad” yap", rule: { name: "Başlıkta marka", enabled: true, logic: "and", conditions: [{ field: "brand", operator: "not_empty", value: "" }], action: { type: "set_field", target: "title", value: "{marka} {ad}" } } },
  { label: "Tüm fiyatları %5 artır", rule: { name: "Komisyon payı", enabled: true, logic: "and", conditions: [], action: { type: "price_percent", value: "5" } } },
  { label: "Pahalı ürünlere özel etiket", rule: { name: "Yüksek fiyat etiketi", enabled: true, logic: "and", conditions: [{ field: "price", operator: "gte", value: "1000" }], action: { type: "set_field", target: "custom_label_0", value: "yuksek-fiyat" } } },
  { label: "Adet artışı 1'den fazla olanları ekleme", rule: { name: "Çoklu adet satılanlar", enabled: true, logic: "and", conditions: [{ field: "order_step", operator: "gt", value: "1" }], action: { type: "skip", value: "" } } },
  { label: "Ağırlığı 1 kg'dan fazla olanları ekleme", rule: { name: "Ağır ürünler", enabled: true, logic: "and", conditions: [{ field: "weight", operator: "gt", value: "1" }], action: { type: "skip", value: "" } } },
  { label: "Çoklu adette paket fiyatı gönder", rule: { name: "Paket fiyatı", enabled: true, logic: "and", conditions: [{ field: "order_step", operator: "gt", value: "1" }], action: { type: "price_times_step", value: "" } } },
  { label: "Stok adedini en fazla 50 göster", rule: { name: "Stok sınırı", enabled: true, logic: "and", conditions: [], action: { type: "cap_stock", value: "50" } } },
];

export function FeedEditor({ feed, mirror }: { feed: FeedProp; mirror: MirrorProp }) {
  const router = useRouter();
  const [name, setName] = React.useState(feed.name);
  const [enabled, setEnabled] = React.useState(feed.enabled);
  const [settings, setSettings] = React.useState<FeedSettings>(feed.settings);
  const [filters, setFilters] = React.useState<FeedFilters>(feed.filters);
  const [rules, setRules] = React.useState<FeedRule[]>(feed.rules);
  const [dirty, setDirty] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [tab, setTab] = React.useState("filters");
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const url = `${origin}/api/feeds/${feed.token}/${platformFile(feed.platform)}`;
  const isGoogle = feed.platform === "google" || feed.platform === "meta";

  // Durum kartı canlı kalsın (üretim/okuma ilerledikçe); taslak state'i korunur.
  React.useEffect(() => { if (!feed.enabled) return; const t = setInterval(() => router.refresh(), 15_000); return () => clearInterval(t); }, [feed.enabled, router]);
  // Kaydedilmemiş değişiklikle sayfadan çıkma uyarısı.
  React.useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const upS = (p: Partial<FeedSettings>) => { setSettings((s) => ({ ...s, ...p })); setDirty(true); };
  const upF = (p: Partial<FeedFilters>) => { setFilters((s) => ({ ...s, ...p })); setDirty(true); };
  const upRules = (fn: (r: FeedRule[]) => FeedRule[]) => { setRules(fn); setDirty(true); };

  const save = async () => {
    setBusy(true);
    const r = await savePlatformFeedAction(feed.id, { name, enabled, settings, filters, rules });
    setBusy(false);
    if (!r.ok) { toast.error(r.error); return; }
    setDirty(false); toast.success(enabled ? "Kaydedildi — feed 1 dk içinde yeniden üretilir" : "Kaydedildi");
    router.refresh();
  };
  const toggle = async (on: boolean) => {
    setEnabled(on);
    const r = await savePlatformFeedAction(feed.id, { enabled: on });
    if (!r.ok) { toast.error(r.error); setEnabled(!on); return; }
    toast.success(on ? "Feed açıldı" : "Feed kapatıldı — adres 404 döner"); router.refresh();
  };
  const run = async (mode: "generate" | "full") => {
    if (dirty && !(await confirmDialog({ title: "Kaydedilmemiş değişiklikler", text: "Üretim KAYITLI ayarlarla yapılır. Önce kaydetmek ister misiniz? (Hayır: kayıtlı ayarlarla üret)", confirmText: "Kaydet ve üret" }))) {
      // kayıtlı ayarlarla devam
    } else if (dirty) { await save(); }
    const r = await runPlatformFeedAction(feed.id, mode);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(mode === "full" ? "Siteden tam okuma başladı (büyük sitelerde birkaç dakika sürer)" : r.queued ? "Üretim sıraya alındı" : "Zaten sırada / çalışıyor");
  };
  const copy = async () => { if (await copyToClipboard(url)) toast.success("Feed adresi kopyalandı"); else toast.error("Kopyalanamadı — adresi elle seçin"); };

  const skipped = Object.entries(feed.skipped).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-4 pb-20">
      {/* Durum */}
      <Card><CardContent className="space-y-4 pt-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{platformLabel(feed.platform)}</Badge>
              <span className="text-sm text-muted-foreground">Site: <b className="text-foreground">{feed.channelName}</b></span>
            </div>
            <Input value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} className="max-w-md font-medium" aria-label="Feed adı" />
          </div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={enabled} onCheckedChange={toggle} /> {enabled ? "Açık" : "Kapalı"}</label>
        </div>
        <div className="flex items-center gap-2">
          <Input readOnly value={url} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
          <Button type="button" variant="outline" size="sm" onClick={copy}><Copy className="size-4" /> Kopyala</Button>
        </div>
        <p className="text-[11px] text-muted-foreground">Bu adresi {platformLabel(feed.platform)} panelinde feed (veri akışı) adresi olarak girin. Eski WordPress feed adresi varsa bununla değiştirin.</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Feed'deki ürün" value={feed.items.toLocaleString("tr-TR")} sub={mb(feed.bytes)} />
          <Stat label="Sitedeki ürün (ayna)" value={mirror.productCount.toLocaleString("tr-TR")} sub={`Tam okuma: ${when(mirror.fullSyncedAt)}`} />
          <Stat label="Son üretim" value={when(feed.generatedAt)} />
          <Stat label="Son siteden okuma" value={when(mirror.incrementalSyncedAt)} />
        </div>
        {(feed.error || mirror.syncError) && <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {feed.error || mirror.syncError}</div>}
        {!mirror.fullSyncedAt && enabled && <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-3 text-sm"><Loader2 className="size-4 animate-spin" /> Ürünler siteden ilk kez okunuyor; bitince feed otomatik üretilir.</div>}
        {skipped.length > 0 && <p className="text-xs text-muted-foreground">Feed'e girmeyenler: {skipped.map(([k, n]) => `${FILTER_REASONS[k] ?? k}: ${n.toLocaleString("tr-TR")}`).join(" · ")}</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!enabled} onClick={() => run("generate")}><Play className="size-4" /> Şimdi üret</Button>
          <Button size="sm" variant="outline" disabled={!enabled} onClick={() => run("full")}><RefreshCw className="size-4" /> Siteden tam yeniden oku</Button>
          <Button size="sm" variant="outline" onClick={async () => { const r = await registerFeedWebhooksAction(feed.channelId); if (r.ok) { toast.success(`Anlık güncelleme webhook'ları kuruldu (${r.created ?? 0} yeni, ${r.updated ?? 0} güncellendi)`); router.refresh(); } else toast.error(r.error ?? "Kurulamadı"); }}>
            <Zap className="size-4" /> {mirror.webhooksAt ? "Webhook'ları yeniden kur" : "Anlık güncellemeyi kur"}
          </Button>
          <Button size="sm" variant="ghost" onClick={async () => { if (await confirmDialog({ title: "Feed adresini yenile", text: "Eski adres çalışmayı bırakır; platformda yeni adresi girmeniz gerekir. Devam edilsin mi?", confirmText: "Yenile", danger: true })) { await regeneratePlatformFeedTokenAction(feed.id); toast.success("Adres yenilendi"); router.refresh(); } }}><KeyRound className="size-4" /> Adresi yenile</Button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          {mirror.webhooksAt ? `Anlık güncelleme açık (webhook: ${when(mirror.webhooksAt)}). ` : "Anlık güncelleme için webhook kurun: sitede doğrudan yapılan ürün ekleme/silme/fiyat/stok değişiklikleri 1-2 dk içinde feed'e yansır. "}
          pivoxml'in kendi fiyat/stok güncellemeleri her durumda anında yansır; ayrıca site {(REFRESH_OPTIONS.find((o) => o.v === (feed.settings.refreshMinutes ?? 120))?.label ?? "2 saatte bir").replace(" (varsayılan)", "").toLocaleLowerCase("tr-TR")} değişenler için taranır (Feed Ayarları &gt; Güncelleme zamanlaması), her gece tüm katalog kontrol edilir.
        </p>
      </CardContent></Card>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="filters">Filtreler</TabsTrigger>
          <TabsTrigger value="rules">Kurallar {rules.length > 0 && <span className="ml-1 rounded bg-muted px-1.5 text-[10px]">{rules.length}</span>}</TabsTrigger>
          <TabsTrigger value="settings">Feed Ayarları</TabsTrigger>
          <TabsTrigger value="preview">Önizleme / Test</TabsTrigger>
          <TabsTrigger value="log">Değişiklik Günlüğü</TabsTrigger>
          <TabsTrigger value="hits">Erişim Günlüğü</TabsTrigger>
        </TabsList>
        <TabsContent value="filters"><FiltersPanel channelId={feed.channelId} f={filters} up={upF} /></TabsContent>
        <TabsContent value="rules"><RulesPanel feedId={feed.id} rules={rules} upRules={upRules} filters={filters} settings={settings} /></TabsContent>
        <TabsContent value="settings"><SettingsPanel s={settings} up={upS} isGoogle={isGoogle} /></TabsContent>
        <TabsContent value="preview"><PreviewPanel feedId={feed.id} draft={{ settings, filters, rules }} /></TabsContent>
        <TabsContent value="log"><ChangeLog feedId={feed.id} /></TabsContent>
        <TabsContent value="hits"><AccessLog feedId={feed.id} /></TabsContent>
      </Tabs>

      {dirty && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
            <span className="text-sm text-muted-foreground">Kaydedilmemiş değişiklikler var. Kaydetmeden önce <b>Önizleme / Test</b> sekmesinde sonucu görebilirsiniz.</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setTab("preview")}><Eye className="size-4" /> Önizle</Button>
              <Button size="sm" disabled={busy} onClick={save}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border bg-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-base font-semibold tabular-nums">{value}</div>
      {sub && <div className="truncate text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}
function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card><CardContent className="space-y-3 pt-5">
      <div><p className="text-sm font-medium">{title}</p>{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>
      {children}
    </CardContent></Card>
  );
}
function Check({ checked, onChange, label, tip }: { checked: boolean; onChange: (v: boolean) => void; label: string; tip?: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-primary" />
      {label}{tip && <InfoTip text={tip} />}
    </label>
  );
}
function NumField({ label, value, onChange, placeholder, tip }: { label: string; value: number | null | undefined; onChange: (v: number | null) => void; placeholder?: string; tip?: string }) {
  const [raw, setRaw] = React.useState(value == null ? "" : String(value));
  return (
    <label className="block space-y-1 text-xs">
      <span className="flex items-center text-muted-foreground">{label}{tip && <InfoTip text={tip} />}</span>
      <Input inputMode="decimal" value={raw} placeholder={placeholder} onChange={(e) => { setRaw(e.target.value); onChange(numIn(e.target.value)); }} />
    </label>
  );
}
const lines = (v: string[] | undefined) => (v ?? []).join("\n");
const toLines = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);

// ── Filtreler ──────────────────────────────────────────────────────────────────
function FiltersPanel({ channelId, f, up }: { channelId: string; f: FeedFilters; up: (p: Partial<FeedFilters>) => void }) {
  const [facets, setFacets] = React.useState<{ brands: { key: string; label: string }[]; categories: { key: string; label: string }[] } | null>(null);
  React.useEffect(() => {
    let live = true;
    getSiteFacetsAction(channelId).then((r) => { if (live) setFacets({
      brands: r.brands.map((b) => ({ key: b.v, label: `${b.v} (${b.n})` })),
      categories: r.categories.map((c) => ({ key: c.v, label: `${c.v} (${c.n})` })),
    }); }).catch(() => { if (live) setFacets({ brands: [], categories: [] }); });
    return () => { live = false; };
  }, [channelId]);
  // Seçili ama listede olmayan (ör. ürün silindi) değerler de görünsün.
  const withSelected = (opts: { key: string; label: string }[], sel: string[] | undefined) => [...opts, ...(sel ?? []).filter((k) => !opts.some((o) => o.key === k)).map((k) => ({ key: k, label: k }))];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Section title="Stok" hint="Örn. yalnız stoğu 5 ve üstü olanlar: “En az stok” = 5.">
        <Check checked={!!f.onlyInStock} onChange={(v) => up({ onlyInStock: v })} label="Yalnız stoktaki ürünler" tip="Stokta olmayanlar feed'e girmez (Google için genelde kapalı bırakılır; stok dışı ürün 'out_of_stock' olarak gönderilir)." />
        <div className="grid grid-cols-2 gap-3">
          <NumField label="En az stok adedi" value={f.minStock} onChange={(v) => up({ minStock: v })} placeholder="ör. 5" tip="Stok adedi bu değerin altındaysa ürün girmez. Stok yönetimi kapalı ürünlerde 'bilinmeyen stok adedi' ayarı kullanılır." />
          <NumField label="En fazla stok adedi" value={f.maxStock} onChange={(v) => up({ maxStock: v })} />
        </div>
      </Section>
      <Section title="Görsel ve içerik">
        <Check checked={f.requireImage !== false} onChange={(v) => up({ requireImage: v })} label="Yalnız görseli olanlar" tip="Google/Meta görselsiz ürünü kabul etmediği için bu platformlarda görselsizler her durumda atlanır." />
        <NumField label="En az görsel sayısı" value={f.minImages} onChange={(v) => up({ minImages: v })} placeholder="ör. 2" />
        <div className="grid grid-cols-2 gap-2">
          <Check checked={!!f.requireGtin} onChange={(v) => up({ requireGtin: v })} label="Barkodu (GTIN) olanlar" />
          <Check checked={!!f.requireBrand} onChange={(v) => up({ requireBrand: v })} label="Markası olanlar" />
          <Check checked={!!f.requireSku} onChange={(v) => up({ requireSku: v })} label="SKU'su olanlar" />
          <Check checked={!!f.requireDescription} onChange={(v) => up({ requireDescription: v })} label="Açıklaması olanlar" />
        </div>
      </Section>
      <Section title="Fiyat" hint="KDV dahil satış fiyatı (indirimdeyse indirimli fiyat) üzerinden.">
        <div className="grid grid-cols-2 gap-3">
          <NumField label="En düşük fiyat (₺)" value={f.priceMin} onChange={(v) => up({ priceMin: v })} />
          <NumField label="En yüksek fiyat (₺)" value={f.priceMax} onChange={(v) => up({ priceMax: v })} />
        </div>
        <Check checked={!!f.onlyOnSale} onChange={(v) => up({ onlyOnSale: v })} label="Yalnız indirimdeki ürünler" />
      </Section>
      <Section title="Kaynak ve ürün tipi">
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Kaynak</span>
            <select className={sel} value={f.source ?? "all"} onChange={(e) => up({ source: e.target.value as FeedFilters["source"] })}>
              <option value="all">Sitedeki tüm ürünler</option>
              <option value="pivoxml">Yalnız pivoxml'den yayınlananlar</option>
              <option value="site_only">Yalnız pivoxml'de olmayanlar</option>
            </select>
          </label>
          <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Ürün tipi</span>
            <select className={sel} value={f.productType ?? "all"} onChange={(e) => up({ productType: e.target.value as FeedFilters["productType"] })}>
              <option value="all">Basit + varyasyonlar</option>
              <option value="simple">Yalnız basit ürünler</option>
              <option value="variation">Yalnız varyasyonlar</option>
            </select>
          </label>
        </div>
      </Section>
      <Section title="Kategori" hint="Üst kategori seçilirse alt kategorileri de kapsar.">
        {!facets ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : <>
          <div className="space-y-1 text-xs"><span className="text-muted-foreground">Yalnız bu kategoriler</span>
            <MultiSelect key={`ci-${facets.categories.length}`} name="ci" options={withSelected(facets.categories, f.categoriesInclude)} defaultValue={f.categoriesInclude ?? []} onChange={(v) => up({ categoriesInclude: v })} placeholder="Tümü" /></div>
          <div className="space-y-1 text-xs"><span className="text-muted-foreground">Bu kategorileri hariç tut</span>
            <MultiSelect key={`ce-${facets.categories.length}`} name="ce" options={withSelected(facets.categories, f.categoriesExclude)} defaultValue={f.categoriesExclude ?? []} onChange={(v) => up({ categoriesExclude: v })} placeholder="Yok" /></div>
          {!facets.categories.length && <p className="text-xs text-muted-foreground">Ayna henüz boş; ürünler siteden okununca seçenekler gelir.</p>}
        </>}
      </Section>
      <Section title="Marka">
        {!facets ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : <>
          <div className="space-y-1 text-xs"><span className="text-muted-foreground">Yalnız bu markalar</span>
            <MultiSelect key={`bi-${facets.brands.length}`} name="bi" options={withSelected(facets.brands, f.brandsInclude)} defaultValue={f.brandsInclude ?? []} onChange={(v) => up({ brandsInclude: v })} placeholder="Tümü" /></div>
          <div className="space-y-1 text-xs"><span className="text-muted-foreground">Bu markaları hariç tut</span>
            <MultiSelect key={`be-${facets.brands.length}`} name="be" options={withSelected(facets.brands, f.brandsExclude)} defaultValue={f.brandsExclude ?? []} onChange={(v) => up({ brandsExclude: v })} placeholder="Yok" /></div>
        </>}
      </Section>
      <Section title="SKU listeleri" hint="Her satıra (veya virgülle) bir SKU. Varyasyonlarda varyasyon SKU'su.">
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Yalnız bu SKU'lar</span>
            <textarea className="min-h-28 w-full rounded-md border border-input bg-transparent p-2 font-mono text-xs" defaultValue={lines(f.skuInclude)} onChange={(e) => up({ skuInclude: toLines(e.target.value) })} /></label>
          <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Bu SKU'ları hariç tut</span>
            <textarea className="min-h-28 w-full rounded-md border border-input bg-transparent p-2 font-mono text-xs" defaultValue={lines(f.skuExclude)} onChange={(e) => up({ skuExclude: toLines(e.target.value) })} /></label>
        </div>
      </Section>
      <div className="lg:col-span-2">
        <Section title="Özel koşullar (gelişmiş)" hint="Yukarıdakilere ek olarak ürün bu koşulları da sağlamalı. Ör. “Ürün adı içerir Toner” VEYA “Kategori içerir Kartuş”.">
          <ConditionsEditor conds={f.conditions ?? []} logic={f.logic ?? "and"} onChange={(conditions, logic) => up({ conditions, logic })} />
        </Section>
      </div>
    </div>
  );
}

function ConditionsEditor({ conds, logic, onChange, emptyText = "Koşul yok — tüm ürünler." }: { conds: FeedCondition[]; logic: "and" | "or"; onChange: (c: FeedCondition[], logic: "and" | "or") => void; emptyText?: string }) {
  const set = (i: number, p: Partial<FeedCondition>) => onChange(conds.map((c, j) => (j === i ? { ...c, ...p } : c)), logic);
  return (
    <div className="space-y-2">
      {conds.length > 1 && (
        <select className={`${sel} max-w-xs`} value={logic} onChange={(e) => onChange(conds, e.target.value as "and" | "or")}>
          <option value="and">Ve (tüm koşullar sağlanmalı)</option>
          <option value="or">Veya (en az bir koşul sağlanmalı)</option>
        </select>
      )}
      {!conds.length && <p className="text-xs text-muted-foreground">{emptyText}</p>}
      {conds.map((c, i) => (
        <div key={i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.3fr)_auto]">
          <select className={sel} value={c.field} onChange={(e) => set(i, { field: e.target.value as FeedCondition["field"] })}>
            {FEED_FIELDS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
          <select className={sel} value={c.operator} onChange={(e) => set(i, { operator: e.target.value as FeedCondition["operator"] })}>
            {FEED_OPERATORS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
          {noValueOps.has(c.operator) ? <div /> : <Input value={c.value} onChange={(e) => set(i, { value: e.target.value })} placeholder="değer" />}
          <Button type="button" variant="ghost" size="icon" className="size-9 text-muted-foreground hover:text-destructive" onClick={() => onChange(conds.filter((_, j) => j !== i), logic)}><Trash2 className="size-4" /></Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...conds, { field: "stock", operator: "gte", value: "" }], logic)}><Plus className="size-4" /> Koşul ekle</Button>
    </div>
  );
}

// ── Kurallar ───────────────────────────────────────────────────────────────────
function RulesPanel({ feedId, rules, upRules, filters, settings }: { feedId: string; rules: FeedRule[]; upRules: (fn: (r: FeedRule[]) => FeedRule[]) => void; filters: FeedFilters; settings: FeedSettings }) {
  // Kural sayaçları: değişiklikten 1 sn sonra (taslakla) yeniden say.
  const [stats, setStats] = React.useState<{ eligible: number; byId: Record<string, number> } | null>(null);
  const [counting, setCounting] = React.useState(false);
  const [listOf, setListOf] = React.useState<{ rule: FeedRule; matched: boolean } | null>(null);
  const key = JSON.stringify({ rules: rules.map((r) => ({ id: r.id, logic: r.logic, conditions: r.conditions })), filters, settings });
  React.useEffect(() => {
    if (!rules.length) { setStats(null); return; }
    let live = true;
    const t = setTimeout(async () => {
      setCounting(true);
      try {
        const r = await ruleStatsAction(feedId, { settings, filters, rules });
        if (live && r.ok) setStats({ eligible: r.eligible, byId: Object.fromEntries(r.rules.map((x) => [x.id, x.matched])) });
      } catch { /* sayaç opsiyonel */ } finally { if (live) setCounting(false); }
    }, 1000);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, feedId]);
  const set = (id: string, p: Partial<FeedRule>) => upRules((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const move = (i: number, d: -1 | 1) => upRules((rs) => { const n = [...rs]; const j = i + d; if (j < 0 || j >= n.length) return rs; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const add = (r?: Omit<FeedRule, "id">) => upRules((rs) => [...rs, { id: rid(), ...(r ?? { name: `Kural ${rs.length + 1}`, enabled: true, logic: "and", conditions: [], action: { type: "skip", value: "" } }) }]);
  return (
    <div className="space-y-3">
      <Card><CardContent className="space-y-2 pt-5 text-xs text-muted-foreground">
        <p>Kurallar filtrelerden geçen ürünlere <b>yukarıdan aşağı sırayla</b> uygulanır (XML Kuralları gibi: koşul → eylem). Koşulsuz kural tüm ürünlere uygulanır.
          Değerlerde <code>{"{ad}"}</code> <code>{"{marka}"}</code> <code>{"{sku}"}</code> <code>{"{kategori}"}</code> <code>{"{fiyat}"}</code> <code>{"{adet}"}</code> kullanılabilir.
          “Adet artış miktarı” ve “Ağırlık” pivoxml ürün kartından gelir (pivoxml'de olmayan site ürünlerinde boştur, sayısal koşula uymaz).</p>
        {rules.length > 0 && <p className="text-foreground">{stats ? <>Filtrelerden geçen ürün: <b className="tabular-nums">{stats.eligible.toLocaleString("tr-TR")}</b> — her kuralın altında kaç ürünün koşula uyduğu görünür (kaydetmeden, anlık).</> : counting ? "Sayılıyor…" : null}</p>}
        <div className="flex flex-wrap gap-1.5">
          <span className="py-1">Hazır kalıplar:</span>
          {RULE_PRESETS.map((p) => <Button key={p.label} type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => add(p.rule)}><Plus className="size-3" /> {p.label}</Button>)}
        </div>
      </CardContent></Card>
      {rules.map((r, i) => (
        <Card key={r.id} className={r.enabled ? "" : "opacity-60"}><CardContent className="space-y-3 pt-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-full bg-muted text-xs font-semibold">{i + 1}</span>
            <Input value={r.name} onChange={(e) => set(r.id, { name: e.target.value })} className="h-8 max-w-xs" />
            <label className="flex items-center gap-1.5 text-xs"><Switch checked={r.enabled} onCheckedChange={(v) => set(r.id, { enabled: v })} /> {r.enabled ? "Aktif" : "Pasif"}</label>
            <div className="ml-auto flex gap-1">
              <Button type="button" variant="ghost" size="icon" className="size-8" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></Button>
              <Button type="button" variant="ghost" size="icon" className="size-8" disabled={i === rules.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></Button>
              <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => upRules((rs) => rs.filter((x) => x.id !== r.id))}><Trash2 className="size-4" /></Button>
            </div>
          </div>
          {stats && stats.byId[r.id] !== undefined && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button type="button" title="Uyan ürünleri listele" onClick={() => setListOf({ rule: r, matched: true })} className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 hover:bg-primary/20">Uyan: <b className="tabular-nums">{stats.byId[r.id].toLocaleString("tr-TR")}</b></button>
              <button type="button" title="Uymayan ürünleri listele" onClick={() => setListOf({ rule: r, matched: false })} className="rounded-full border px-2 py-0.5 text-muted-foreground hover:bg-muted">Uymayan: <b className="tabular-nums">{(stats.eligible - stats.byId[r.id]).toLocaleString("tr-TR")}</b></button>
              {r.action.type === "skip" && r.enabled && <span className="text-muted-foreground">→ {stats.byId[r.id].toLocaleString("tr-TR")} ürün feed'e eklenmeyecek</span>}
              {counting && <Loader2 className="size-3 animate-spin text-muted-foreground" />}
            </div>
          )}
          <div className="space-y-1"><p className="text-xs font-medium">Koşullar</p>
            <ConditionsEditor conds={r.conditions} logic={r.logic} onChange={(conditions, logic) => set(r.id, { conditions, logic })} emptyText="Koşul yok — kural tüm ürünlere uygulanır." /></div>
          <div className="space-y-1"><p className="text-xs font-medium">Eylem</p>
            <div className="grid gap-2 sm:grid-cols-3">
              <select className={sel} value={r.action.type} onChange={(e) => set(r.id, { action: { ...r.action, type: e.target.value as FeedRule["action"]["type"], ...(e.target.value === "set_field" && !r.action.target ? { target: "title" } : {}) } })}>
                {FEED_ACTIONS.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
              </select>
              {r.action.type === "set_field" && (
                <select className={sel} value={r.action.target ?? "title"} onChange={(e) => set(r.id, { action: { ...r.action, target: e.target.value as FeedRule["action"]["target"] } })}>
                  {FEED_SET_TARGETS.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
                </select>
              )}
              {r.action.type !== "skip" && r.action.type !== "price_times_step" && (
                <Input className={r.action.type === "set_field" ? "" : "sm:col-span-2"} value={r.action.value ?? ""} onChange={(e) => set(r.id, { action: { ...r.action, value: e.target.value } })}
                  placeholder={actionPlaceholder(r.action.type)} />
              )}
            </div>
          </div>
        </CardContent></Card>
      ))}
      <Button type="button" variant="outline" onClick={() => add()}><Plus className="size-4" /> Kural ekle</Button>
      <RuleMatchesModal open={!!listOf} onClose={() => setListOf(null)} feedId={feedId} draft={{ settings, filters, rules }} rule={listOf ? rules.find((x) => x.id === listOf.rule.id) ?? listOf.rule : null} matched={listOf?.matched ?? true} />
    </div>
  );
}
function actionPlaceholder(t: string): string {
  switch (t) {
    case "price_percent": return "ör. 5 (artır) veya -3 (azalt)";
    case "price_amount": return "ör. 25 veya -10 (₺)";
    case "set_stock": case "cap_stock": return "ör. 10";
    case "replace_title": return "eski metin=>yeni metin";
    case "prefix_title": case "suffix_title": return "ör. {marka} veya - Hızlı Kargo";
    default: return "değer ({ad} {marka} {sku} {kategori} {fiyat})";
  }
}

// ── Ayarlar ────────────────────────────────────────────────────────────────────
function SettingsPanel({ s, up, isGoogle }: { s: FeedSettings; up: (p: Partial<FeedSettings>) => void; isGoogle: boolean }) {
  const txt = (label: string, k: "brandFallback" | "googleCategory" | "titleTemplate" | "linkQuery", placeholder: string, tip?: string) => (
    <label className="block space-y-1 text-xs"><span className="flex items-center text-muted-foreground">{label}{tip && <InfoTip text={tip} />}</span>
      <Input defaultValue={s[k] ?? ""} placeholder={placeholder} onChange={(e) => up({ [k]: e.target.value })} /></label>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Section title="Başlık, marka ve kategori">
        {txt("Başlık şablonu", "titleTemplate", "boş = ürün adı · ör. {marka} {ad}", "Kullanılabilir: {ad} {marka} {sku} {kategori} {fiyat}. Başlığı kurallarla da değiştirebilirsiniz.")}
        {txt("Yedek marka", "brandFallback", "boşsa site adı", "Markası olmayan ürünlerde yazılır.")}
        {isGoogle && txt("Google ürün kategorisi", "googleCategory", "ör. 356 veya tam yol", "Tüm ürünlere uygulanır. Ürün grubuna göre farklı kategori için kural kullanın (Alana Değer Ata → Google ürün kategorisi).")}
        <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Açıklama kaynağı</span>
          <select className={sel} value={s.descriptionSource ?? "long"} onChange={(e) => up({ descriptionSource: e.target.value as FeedSettings["descriptionSource"] })}>
            <option value="long">Uzun açıklama (yoksa kısa)</option><option value="short">Kısa açıklama (yoksa uzun)</option>
          </select></label>
      </Section>
      <Section title="Fiyat" hint="Site fiyatı KDV dahil olarak alınır (site KDV hariç fiyat giriyorsa vergi sınıfının oranı eklenir).">
        <NumField label="Tüm fiyatlara % ayar" value={s.priceAdjustPercent} onChange={(v) => up({ priceAdjustPercent: v })} placeholder="ör. 5 veya -3" tip="Platform komisyonu vb. için. Google/Meta feed'inde UYGULANMAZ (fiyat ürün sayfasıyla aynı olmalı — Merchant kuralı)." />
        <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Yuvarlama</span>
          <select className={sel} value={s.priceRounding ?? "none"} onChange={(e) => up({ priceRounding: e.target.value as FeedSettings["priceRounding"] })}>
            <option value="none">Yok (kuruşlu)</option><option value="integer">Tam sayıya yuvarla</option><option value="x90">,90 ile bitir (123,45 → 123,90)</option>
          </select></label>
        <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Adet katlı ürünlerde paket fiyatı (Google)</span>
          <select className={sel} value={s.autoMultipack ? "on" : "off"} onChange={(e) => up({ autoMultipack: e.target.value === "on" })}>
            <option value="off">Kapalı — birim fiyat gönder</option><option value="on">Açık — adet × birim fiyat + multipack</option>
          </select>
          <span className="block text-[11px] text-muted-foreground">Yalnız N'li satılan ürünlerde. Açmadan önce ürün sayfası paket fiyatını göstermeli; aksi hâlde Google fiyat uyuşmazlığı verebilir.</span></label>
      </Section>
      <Section title="Kargo ve teslimat" hint={isGoogle ? "Google'a g:shipping (TR) olarak gönderilir. Boş bırakılırsa Merchant Center'daki kargo ayarı geçerli olur." : "Akakçe kargo ücreti (shipPrice) ve teslim süresi."}>
        <div className="grid grid-cols-2 gap-3">
          <NumField label="Ücretsiz kargo eşiği (₺)" value={s.shippingFreeMin} onChange={(v) => up({ shippingFreeMin: v })} placeholder="boş = site eşiği" />
          <NumField label="Eşik altı kargo ücreti (₺)" value={s.shippingCost} onChange={(v) => up({ shippingCost: v })} placeholder="boş = site kargo ücreti" />
          <NumField label="Varsayılan teslim süresi (gün)" value={s.defaultDeliveryDays} onChange={(v) => up({ defaultDeliveryDays: v })} tip="Üründe teslim süresi tanımlı değilse." />
          <NumField label="Bilinmeyen stok adedi" value={s.unknownStockQty} onChange={(v) => up({ unknownStockQty: v })} placeholder="10" tip="Stok yönetimi kapalı ama 'stokta' olan ürünlerde yazılacak adet." />
        </div>
        {!isGoogle && s.shippingCost == null && (
          <p className="rounded-md border border-[var(--sev-warning)]/40 bg-[var(--sev-warning-soft)] px-3 py-2 text-xs text-[var(--sev-warning-fg)]">
            Eşik altı kargo ücreti boş: site ayarlarındaki <strong>Kargo Ücreti</strong> kullanılır. O da boşsa Akakçe'de eşik altındaki ürünler kargo <strong>0 (ücretsiz)</strong> görünür — Site &gt; Düzenle'den kargo ücretini girin.
          </p>
        )}
        <p className="text-[11px] text-muted-foreground">Ürün kartında “Ücretsiz Kargo” açık olan ürünlerde kargo her zaman 0 yazılır (eşikten bağımsız).</p>
      </Section>
      <Section title="Güncelleme zamanlaması" hint="Feed değişikliğe göre kendiliğinden yenilenir: pivoxml'in fiyat/stok güncellemeleri ve (webhook kuruluysa) sitede yapılan değişiklikler 1-2 dk içinde yansır. Aşağıdaki aralık, bunlara EK olarak sitenin değişen ürünler için ne sıklıkla taranacağını belirler; her gece de tüm katalog okunur.">
        <label className="block space-y-1 text-xs"><span className="flex items-center text-muted-foreground">Siteden değişenleri oku<InfoTip text="Ürün listesi site başına ortaktır: aynı sitedeki feedlerden en sık olanı geçerli olur. Kısa aralık sitenize (REST API) biraz daha yük bindirir; webhook kuruluysa 1-2 saat genelde yeterlidir." /></span>
          <select className={sel} value={s.refreshMinutes ?? 120} onChange={(e) => up({ refreshMinutes: Number(e.target.value) })}>
            {REFRESH_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
          </select></label>
      </Section>
      <Section title="Bağlantı ve sınır">
        {txt("Ürün bağlantısına eklenecek parametre", "linkQuery", "ör. utm_source=google&utm_medium=cpc", "Kampanya takibi için ürün linklerinin sonuna eklenir.")}
        <NumField label="En fazla ürün sayısı" value={s.maxItems} onChange={(v) => up({ maxItems: v })} placeholder="boş = sınırsız" />
      </Section>
    </div>
  );
}

// ── Önizleme ───────────────────────────────────────────────────────────────────
function PreviewPanel({ feedId, draft }: { feedId: string; draft: { settings: FeedSettings; filters: FeedFilters; rules: FeedRule[] } }) {
  const [res, setRes] = React.useState<PreviewResult | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [view, setView] = React.useState<"in" | "out">("in");
  const run = async () => {
    setLoading(true);
    try {
      const r = await previewPlatformFeedAction(feedId, draft, q);
      if (!r.ok) { toast.error(r.error); return; }
      setRes(r);
    } catch (e) { toast.error((e as Error).message || "Önizleme başarısız"); }
    finally { setLoading(false); }
  };
  const rows = res ? (view === "in" ? res.included : res.excluded) : [];
  return (
    <Card><CardContent className="space-y-4 pt-5">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1"><p className="text-sm font-medium">Kaydetmeden dene</p><p className="text-xs text-muted-foreground">Ekrandaki (kaydedilmemiş dahil) filtre, kural ve ayarlarla sitedeki ürünler üzerinde feed'i çalıştırır. Bir ürünün neden girmediğini görmek için ad/SKU ile arayın.</p></div>
        <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void run(); }} placeholder="Ad / SKU / Woo ID ara" className="w-56" />
        <Button onClick={run} disabled={loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />} Önizle</Button>
      </div>
      {res && <>
        {res.mirrorEmpty && <p className="rounded-lg border bg-muted/40 p-3 text-sm">Ayna henüz boş — ürünler siteden okununca önizleme dolar.</p>}
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-full border px-2.5 py-1">Değerlendirilen: <b className="tabular-nums">{res.total.toLocaleString("tr-TR")}</b></span>
          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1">Feed'e giren: <b className="tabular-nums">{res.items.toLocaleString("tr-TR")}</b></span>
          {Object.entries(res.skipped).sort((a, b) => b[1] - a[1]).map(([k, n]) => <span key={k} className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1">{FILTER_REASONS[k] ?? k}: <b className="tabular-nums">{n.toLocaleString("tr-TR")}</b></span>)}
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant={view === "in" ? "default" : "outline"} onClick={() => setView("in")}>Girenler ({res.included.length}{res.included.length >= 200 ? "+" : ""})</Button>
          <Button size="sm" variant={view === "out" ? "default" : "outline"} onClick={() => setView("out")}>Girmeyenler ({res.excluded.length}{res.excluded.length >= 300 ? "+" : ""})</Button>
        </div>
        <div className="max-h-[480px] overflow-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted/80 text-xs text-muted-foreground backdrop-blur"><tr>
              <th className="px-3 py-2 text-left">SKU / ID</th><th className="px-3 py-2 text-left">Başlık</th><th className="px-3 py-2 text-left">Marka</th>
              <th className="px-3 py-2 text-right">Fiyat</th><th className="px-3 py-2 text-right">Stok</th>{view === "out" && <th className="px-3 py-2 text-left">Neden</th>}
            </tr></thead>
            <tbody>
              {rows.map((d) => (
                <tr key={`${d.wooId}`} className="border-t">
                  <td className="px-3 py-1.5 font-mono text-xs">{d.id}</td>
                  <td className="max-w-md truncate px-3 py-1.5" title={d.title}>{d.title}</td>
                  <td className="px-3 py-1.5 text-xs">{d.brand}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{d.price.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{d.quantity}</td>
                  {view === "out" && <td className="px-3 py-1.5 text-xs text-amber-700 dark:text-amber-400">{FILTER_REASONS[d.reason ?? ""] ?? d.reason}</td>}
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-xs text-muted-foreground">Kayıt yok.</td></tr>}
            </tbody>
          </table>
        </div>
        {res.xmlSample && <details className="rounded-lg border p-3"><summary className="cursor-pointer text-xs font-medium">Örnek XML çıktısı (ilk ürün)</summary><pre className="mt-2 overflow-x-auto whitespace-pre text-[11px]">{res.xmlSample}</pre></details>}
      </>}
    </CardContent></Card>
  );
}
