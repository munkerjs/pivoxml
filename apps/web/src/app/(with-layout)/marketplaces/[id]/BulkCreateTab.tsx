"use client";
// Toplu ürün açma: pazaryerinde olmayan kartları seç → panel kategorisi başına pazaryeri kategorisi + nitelikler, panel markası başına
// pazaryeri markası BİR KEZ eşlenir → kartlar sırayla gönderilir (publishToMarketplace, tek kartla aynı yol) → onay durumu sorgulanır.
import React from "react";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Clock, Loader2, RefreshCw, Search, Send, XCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { confirmDialog } from "@/lib/confirm";
import type { MpAttribute, MpBrand, MpCategory } from "@/lib/marketplace/types";
import { fetchMpCategoryAttributes, getMpCargoCompanies, searchMpBrands, searchMpCategories } from "../actions";
import { checkMpBatchStatus, publishToMarketplace } from "../../msc/[id]/publishActions";
import { listCreateCandidatesAction, type MpCreateCandidate } from "./bulkCreateActions";

const MAX = 200;
const NONE = "(Kategorisiz)", NOBRAND = "(Markasız)";
type Group = { cat: MpCategory | null; attrs: MpAttribute[]; vals: Record<number, string>; loading: boolean };
type Result = { state: "wait" | "sending" | "sent" | "error" | "done" | "failed"; msg?: string };

export function BulkCreateTab({ channelId, mpLabel }: { channelId: string; mpLabel: string }) {
  const [q, setQ] = React.useState(""); const [inStock, setInStock] = React.useState(true);
  const [rows, setRows] = React.useState<MpCreateCandidate[] | null>(null); const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [step, setStep] = React.useState<1 | 2 | 3>(1);
  const [groups, setGroups] = React.useState<Record<string, Group>>({});
  const [brands, setBrands] = React.useState<Record<string, MpBrand | null>>({});
  const [cargoList, setCargoList] = React.useState<{ id: number; name: string }[]>([]);
  const [cargo, setCargo] = React.useState("17"); const [markup, setMarkup] = React.useState("0");
  const [results, setResults] = React.useState<Record<string, Result>>({});
  const [running, setRunning] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const r = await listCreateCandidatesAction(channelId, { q, inStock });
      if (!r.ok) { toast.error(r.error ?? "Liste alınamadı"); return; }
      setRows(r.rows ?? []); setTotal(r.total ?? 0);
    } catch (e) { toast.error(`Liste alınamadı: ${(e as Error).message}`); }
    finally { setLoading(false); }
  }, [channelId, q, inStock]);
  React.useEffect(() => { void load(); }, [load]);
  React.useEffect(() => { getMpCargoCompanies(channelId).then((l) => { if (l.length) setCargoList(l); }).catch(() => {}); }, [channelId]);

  const picked = React.useMemo(() => (rows ?? []).filter((r) => sel.has(r.id)), [rows, sel]);
  const catKeys = React.useMemo(() => [...new Set(picked.map((r) => r.category || NONE))], [picked]);
  const brandKeys = React.useMemo(() => [...new Set(picked.map((r) => r.brand || NOBRAND))], [picked]);

  const toStep2 = () => {
    if (!picked.length) { toast.error("En az bir ürün seçin"); return; }
    setGroups((g) => Object.fromEntries(catKeys.map((k) => [k, g[k] ?? { cat: null, attrs: [], vals: {}, loading: false }])));
    setBrands((b) => Object.fromEntries(brandKeys.map((k) => [k, b[k] ?? null])));
    setStep(2);
  };
  const setCat = async (key: string, cat: MpCategory) => {
    setGroups((g) => ({ ...g, [key]: { cat, attrs: [], vals: {}, loading: true } }));
    try {
      const r = await fetchMpCategoryAttributes(channelId, cat.id);
      if (!r.ok) toast.error(r.error ?? "Nitelikler alınamadı");
      setGroups((g) => ({ ...g, [key]: { cat, attrs: r.items ?? [], vals: {}, loading: false } }));
    } catch (e) { toast.error(`Nitelikler alınamadı: ${(e as Error).message}`); setGroups((g) => ({ ...g, [key]: { ...g[key], loading: false } })); }
  };
  const missing = (g: Group) => g.attrs.filter((a) => a.required || a.varianter).filter((a) => { const v = g.vals[a.id]; return !v || v === "custom:"; });
  const ready = catKeys.every((k) => groups[k]?.cat && !groups[k].loading && missing(groups[k]).length === 0) && brandKeys.every((k) => brands[k]);

  const send = async () => {
    if (!ready) { toast.error("Tüm kategori, nitelik ve marka eşlemelerini tamamlayın"); return; }
    const ok = await confirmDialog({ title: `${picked.length} ürünü ${mpLabel}'a gönder`, text: `Ürünler ${mpLabel}'da yeni ürün olarak açılacak (onay ${mpLabel} tarafında birkaç dakika sürer). Fiyat kartların pazaryeri fiyatından + %${markup || 0} marjla hesaplanır.`, confirmText: "Gönder" });
    if (!ok) return;
    setStep(3); setRunning(true);
    setResults(Object.fromEntries(picked.map((r) => [r.id, { state: "wait" } as Result])));
    for (const r of picked) {
      const g = groups[r.category || NONE]; const b = brands[r.brand || NOBRAND]!;
      const attributes = Object.entries(g.vals).flatMap(([id, v]): { attributeId: number; attributeValueId?: number; customAttributeValue?: string }[] => !v ? [] : v.startsWith("custom:") ? (v.slice(7).trim() ? [{ attributeId: Number(id), customAttributeValue: v.slice(7).trim() }] : []) : [{ attributeId: Number(id), attributeValueId: Number(v) }]);
      setResults((x) => ({ ...x, [r.id]: { state: "sending" } }));
      try {
        const res = await publishToMarketplace(r.id, channelId, {
          barcode: r.barcode, categoryId: g.cat!.id, categoryName: g.cat!.path, brandId: b.id, brandName: b.name,
          cargoCompanyId: parseInt(cargo, 10) || 17, attributes, markupPct: parseFloat(markup.replace(",", ".")) || 0,
        });
        setResults((x) => ({ ...x, [r.id]: res.ok ? { state: "sent" } : { state: "error", msg: res.error } }));
      } catch (e) { setResults((x) => ({ ...x, [r.id]: { state: "error", msg: (e as Error).message } })); }
    }
    setRunning(false);
    toast.success("Gönderim bitti — birkaç dakika sonra 'Onay durumunu sorgula'ya basın.");
  };
  const check = async () => {
    setRunning(true);
    for (const r of picked) {
      if (results[r.id]?.state !== "sent") continue;
      try {
        const res = await checkMpBatchStatus(r.id, channelId);
        if (!res.ok || !res.result) continue;
        const st = res.result;
        if (st.status === "done" || st.status === "failed") setResults((x) => ({ ...x, [r.id]: st.failed || st.status === "failed" ? { state: "failed", msg: st.errors?.join(" · ") || "Reddedildi" } : { state: "done" } }));
      } catch { /* sonraki */ }
    }
    setRunning(false);
  };

  const counts = Object.values(results).reduce((a, r) => ({ ...a, [r.state]: (a[r.state] ?? 0) + 1 }), {} as Record<string, number>);
  const catDone = catKeys.filter((k) => groups[k]?.cat && !groups[k].loading && missing(groups[k]).length === 0).length;
  const brandDone = brandKeys.filter((k) => brands[k]).length;
  const allVisSel = !!rows?.length && rows.slice(0, MAX).every((r) => sel.has(r.id));
  const toggle = (id: string, on: boolean) => setSel((s) => { const n = new Set(s); if (on) { if (n.size >= MAX) { toast.error(`En çok ${MAX} ürün`); return s; } n.add(id); } else n.delete(id); return n; });

  return (
    <div className="space-y-4">
      <Stepper step={step} />

      {step === 1 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Açılacak ürünleri seçin</CardTitle>
            <CardDescription>{mpLabel}&apos;da henüz olmayan, barkodu ve görseli olan panel kartları. Bir seferde en çok {MAX} ürün.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[16rem] flex-1 sm:max-w-sm"><Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()} placeholder="Ad, barkod ya da stok kodu ara" className="pl-8" /></div>
              <label className="flex items-center gap-2 text-sm"><Switch checked={inStock} onCheckedChange={setInStock} /> Yalnız stoktakiler</label>
              <Button size="sm" variant="outline" onClick={load} disabled={loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Ara</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm">
              <span className="tabular-nums"><b>{total.toLocaleString("tr-TR")}</b> aday{total > (rows?.length ?? 0) ? <span className="text-muted-foreground"> · ilk {rows?.length} gösteriliyor</span> : null}</span>
              <span className="text-muted-foreground">·</span>
              <span className="tabular-nums"><b>{sel.size}</b> seçili</span>
              {sel.size > 0 && <Button size="sm" variant="ghost" className="h-7" onClick={() => setSel(new Set())}>Seçimi temizle</Button>}
              <Button size="sm" className="ml-auto" onClick={toStep2} disabled={!sel.size}>Devam et <ArrowRight className="size-4" /></Button>
            </div>
            <div className="max-h-[60vh] overflow-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-muted text-left text-xs text-muted-foreground"><tr>
                  <th className="w-10 px-3 py-2"><input type="checkbox" className="size-4 accent-primary" checked={allVisSel} onChange={(e) => setSel(e.target.checked ? new Set((rows ?? []).slice(0, MAX).map((r) => r.id)) : new Set())} /></th>
                  <th className="px-3 py-2">Ürün</th><th className="px-3 py-2">Kategori</th><th className="px-3 py-2">Marka</th><th className="px-3 py-2 text-right">Stok</th>
                </tr></thead>
                <tbody>
                  {(rows ?? []).map((r) => (
                    <tr key={r.id} onClick={() => toggle(r.id, !sel.has(r.id))} className={cn("cursor-pointer border-t hover:bg-muted/40", sel.has(r.id) && "bg-primary/5")}>
                      <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}><input type="checkbox" className="size-4 accent-primary" checked={sel.has(r.id)} onChange={(e) => toggle(r.id, e.target.checked)} /></td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-3">
                          {r.image ? <img src={r.image} alt="" className="size-10 shrink-0 rounded border bg-white object-contain" /> : <div className="size-10 shrink-0 rounded border bg-muted" />}
                          <div className="min-w-0"><div className="line-clamp-2 font-medium">{r.name}</div><div className="font-mono text-[11px] text-muted-foreground">{r.barcode}{r.sku && r.sku !== r.barcode ? ` · ${r.sku}` : ""}</div></div>
                        </div>
                      </td>
                      <td className="max-w-[14rem] truncate px-3 py-2 text-xs text-muted-foreground" title={r.category ?? undefined}>{r.category ?? "—"}</td>
                      <td className="px-3 py-2 text-xs">{r.brand ?? "—"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.stock.toLocaleString("tr-TR")}</td>
                    </tr>
                  ))}
                  {loading && !rows && <tr><td colSpan={5} className="px-3 py-10 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>}
                  {rows && !rows.length && <tr><td colSpan={5} className="px-3 py-10 text-center text-muted-foreground">Açılacak ürün yok — tüm uygun kartlarınız {mpLabel}&apos;da.</td></tr>}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 2 && (
        <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">Kategoriler ve nitelikler <Badge variant={catDone === catKeys.length ? "success" : "secondary"}>{catDone}/{catKeys.length}</Badge></CardTitle>
                <CardDescription>Her panel kategorisi için {mpLabel} kategorisini bir kez seçin; zorunlu nitelikler o gruptaki tüm ürünlere yazılır.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {catKeys.map((k) => <CategoryGroup key={k} channelId={channelId} label={k} count={picked.filter((r) => (r.category || NONE) === k).length} g={groups[k]} onCat={(c) => setCat(k, c)} onVal={(id, v) => setGroups((g) => ({ ...g, [k]: { ...g[k], vals: { ...g[k].vals, [id]: v } } }))} missing={groups[k] ? missing(groups[k]).map((a) => a.name) : []} />)}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">Markalar <Badge variant={brandDone === brandKeys.length ? "success" : "secondary"}>{brandDone}/{brandKeys.length}</Badge></CardTitle>
                <CardDescription>Panel markasının {mpLabel}&apos;da kayıtlı karşılığını seçin.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {brandKeys.map((k) => <BrandPick key={k} channelId={channelId} label={k} count={picked.filter((r) => (r.brand || NOBRAND) === k).length} value={brands[k] ?? null} onPick={(b) => setBrands((x) => ({ ...x, [k]: b }))} />)}
              </CardContent>
            </Card>
          </div>
          <Card className="h-fit lg:sticky lg:top-4">
            <CardHeader className="pb-3"><CardTitle className="text-base">Gönderim</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="space-y-1.5 rounded-md bg-muted/50 p-3">
                <Row label="Ürün" value={picked.length} />
                <Row label="Kategori" value={`${catDone}/${catKeys.length}`} ok={catDone === catKeys.length} />
                <Row label="Marka" value={`${brandDone}/${brandKeys.length}`} ok={brandDone === brandKeys.length} />
              </div>
              <div className="space-y-1.5"><Label className="text-xs">Kargo firması</Label>
                <select value={cargo} onChange={(e) => setCargo(e.target.value)} className="block h-9 w-full rounded-md border bg-background px-2 text-sm">
                  {(cargoList.length ? cargoList : [{ id: 17, name: "Trendyol Express" }]).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5"><Label className="text-xs">Pazaryeri kâr marjı (%)</Label><Input value={markup} onChange={(e) => setMarkup(e.target.value)} inputMode="decimal" /><p className="text-[11px] text-muted-foreground">Kartın pazaryeri fiyatına eklenir.</p></div>
              <Button className="w-full" onClick={send} disabled={!ready}><Send className="size-4" /> {picked.length} ürünü gönder</Button>
              {!ready && <p className="text-xs text-amber-700 dark:text-amber-400">Gönderebilmek için tüm kategori, zorunlu nitelik ve marka eşlemelerini tamamlayın.</p>}
              <Button variant="ghost" size="sm" className="w-full" onClick={() => setStep(1)}><ArrowLeft className="size-4" /> Seçime dön</Button>
            </CardContent>
          </Card>
        </div>
      )}

      {step === 3 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Gönderim ve onay</CardTitle>
            <CardDescription>{mpLabel} yeni ürünleri birkaç dakika içinde onaylar. Gönderim bitince &quot;Onay durumunu sorgula&quot;ya basın.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {(() => { const n = picked.length || 1; const fin = (counts.sent ?? 0) + (counts.done ?? 0) + (counts.error ?? 0) + (counts.failed ?? 0); return (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-muted-foreground"><span>{running ? "İşleniyor…" : "Gönderim tamamlandı"}</span><span className="tabular-nums">{fin}/{picked.length}</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.round((fin / n) * 100)}%` }} /></div>
              </div>); })()}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Tile label="Sırada" value={(counts.wait ?? 0) + (counts.sending ?? 0)} />
              <Tile label="Onay bekliyor" value={counts.sent ?? 0} tone="text-[var(--sev-notice-fg)]" />
              <Tile label="Onaylandı" value={counts.done ?? 0} tone="text-[var(--sev-success-fg)]" />
              <Tile label="Hata / Ret" value={(counts.error ?? 0) + (counts.failed ?? 0)} tone="text-[var(--sev-critical-fg)]" />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={check} disabled={running || !counts.sent}>{running ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Onay durumunu sorgula</Button>
              <Button size="sm" variant="outline" onClick={() => { setStep(1); setSel(new Set()); setResults({}); void load(); }} disabled={running}>Yeni seçim</Button>
            </div>
            <div className="max-h-[50vh] divide-y overflow-auto rounded-md border text-sm">
              {picked.map((r) => { const s = results[r.id]; return (
                <div key={r.id} className="flex items-start gap-3 px-3 py-2">
                  {s?.state === "done" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : s?.state === "error" || s?.state === "failed" ? <XCircle className="mt-0.5 size-4 shrink-0 text-red-600" /> : s?.state === "sending" ? <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" /> : <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                  <div className="min-w-0 flex-1"><div className="truncate">{r.name}</div>{s?.msg && <div className="text-xs text-red-600">{s.msg}</div>}</div>
                  <span className="shrink-0 text-xs text-muted-foreground">{{ wait: "Sırada", sending: "Gönderiliyor", sent: "Onay bekliyor", error: "Gönderilemedi", done: "Onaylandı", failed: "Reddedildi" }[s?.state ?? "wait"]}</span>
                </div>); })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

const STEPS = ["Ürünleri seç", "Kategori ve marka eşle", "Gönder ve takip et"];
function Stepper({ step }: { step: 1 | 2 | 3 }) {
  return (
    <ol className="flex flex-wrap items-center gap-2 text-sm">
      {STEPS.map((t, i) => { const n = i + 1; const on = n === step, done = n < step; return (
        <li key={t} className="flex items-center gap-2">
          <span className={cn("flex size-6 items-center justify-center rounded-full border text-xs font-semibold", on && "border-primary bg-primary text-primary-foreground", done && "border-emerald-500 bg-emerald-500 text-white", !on && !done && "text-muted-foreground")}>{done ? <Check className="size-3.5" /> : n}</span>
          <span className={cn(on ? "font-medium" : "text-muted-foreground")}>{t}</span>
          {n < STEPS.length && <span className="mx-1 h-px w-8 bg-border" />}
        </li>); })}
    </ol>
  );
}
function Row({ label, value, ok }: { label: string; value: React.ReactNode; ok?: boolean }) {
  return <div className="flex items-center justify-between"><span className="text-muted-foreground">{label}</span><span className={cn("font-medium tabular-nums", ok === true && "text-[var(--sev-success-fg)]", ok === false && "text-amber-700 dark:text-amber-400")}>{value}</span></div>;
}
function Tile({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return <div className="rounded-md border px-3 py-2"><div className="text-[11px] text-muted-foreground">{label}</div><div className={cn("text-xl font-semibold tabular-nums", tone)}>{value}</div></div>;
}

function CategoryGroup({ channelId, label, count, g, onCat, onVal, missing }: { channelId: string; label: string; count: number; g?: Group; onCat: (c: MpCategory) => void; onVal: (id: number, v: string) => void; missing: string[] }) {
  const [q, setQ] = React.useState(label === NONE ? "" : label.split(/[>/,›]/).map((x) => x.trim()).filter(Boolean).pop() ?? "");
  const [hits, setHits] = React.useState<MpCategory[]>([]); const [busy, setBusy] = React.useState(false); const [searched, setSearched] = React.useState(false);
  const search = async () => {
    if (!q.trim()) { toast.info("Aranacak kategori adını yazın"); return; } setBusy(true); setSearched(false);
    try {
      const r = await searchMpCategories(channelId, q);
      if (!r.ok) { toast.error(r.error ?? "Kategori araması hatası"); return; }
      const items = (r.items ?? []).filter((c) => c.leaf);
      setHits(items); setSearched(true);
      if (!items.length) toast.info("Kategori bulunamadı — daha kısa ya da farklı bir kelimeyle arayın (ör. \"kalem\").");
    }
    catch (e) { toast.error(`Kategori araması hatası: ${(e as Error).message}`); } finally { setBusy(false); }
  };
  const attrs = (g?.attrs ?? []).filter((a) => a.required || a.varianter);
  return (
    <div className={cn("space-y-3 rounded-lg border p-3", g?.cat && !missing.length ? "border-emerald-300 bg-emerald-50/40 dark:border-emerald-900 dark:bg-emerald-950/20" : "bg-card")}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {g?.cat && !missing.length ? <CheckCircle2 className="size-4 text-emerald-600" /> : <span className="size-4 rounded-full border-2 border-muted-foreground/40" />}
        <b>{label}</b><span className="text-xs text-muted-foreground">{count} ürün</span>
        {g?.cat && <span className="ml-auto max-w-full truncate rounded bg-muted px-2 py-0.5 text-xs" title={g.cat.path}>→ {g.cat.path}</span>}
      </div>
      <div className="flex gap-2"><Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} placeholder="Pazaryeri kategorisi ara" className="max-w-sm" /><Button size="sm" variant="outline" onClick={search} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : "Ara"}</Button></div>
      {searched && !hits.length && <p className="text-xs text-muted-foreground">Sonuç yok — farklı bir kelime deneyin.</p>}
      {hits.length > 0 && <div className="max-h-48 overflow-auto rounded-md border bg-background text-xs shadow-sm">{hits.map((c) => <button key={c.id} type="button" onClick={() => { onCat(c); setHits([]); }} className="block w-full border-b px-3 py-1.5 text-left last:border-0 hover:bg-muted">{c.path}</button>)}</div>}
      {g?.loading && <Loader2 className="size-4 animate-spin" />}
      {attrs.length > 0 && (
        <div className="grid gap-3 border-t pt-3 sm:grid-cols-2">
          {attrs.map((a) => (
            <label key={a.id} className="text-xs">{a.name}{a.required && " *"}
              {a.values.length > 0 && !a.allowCustom ? (
                <select value={g!.vals[a.id] ?? ""} onChange={(e) => onVal(a.id, e.target.value)} className="mt-1 block w-full rounded-md border bg-background px-2 py-1 text-sm">
                  <option value="">Seçin…</option>{a.values.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              ) : (
                <Input value={(g!.vals[a.id] ?? "").replace(/^custom:/, "")} onChange={(e) => onVal(a.id, `custom:${e.target.value}`)} className="mt-1" placeholder={a.values.length ? a.values.slice(0, 3).map((v) => v.name).join(", ") : ""} />
              )}
            </label>
          ))}
        </div>
      )}
      {g?.cat && missing.length > 0 && <div className="text-xs text-amber-700 dark:text-amber-400">Eksik: {missing.join(", ")} (bu gruptaki tüm ürünlere aynı değer yazılır)</div>}
    </div>
  );
}

function BrandPick({ channelId, label, count, value, onPick }: { channelId: string; label: string; count: number; value: MpBrand | null; onPick: (b: MpBrand) => void }) {
  const [q, setQ] = React.useState(label === NOBRAND ? "" : label);
  const [hits, setHits] = React.useState<MpBrand[]>([]); const [busy, setBusy] = React.useState(false);
  const search = async () => {
    if (!q.trim()) return; setBusy(true);
    try { const r = await searchMpBrands(channelId, q); if (r.ok) { setHits(r.items ?? []); if (!(r.items ?? []).length) toast.info("Marka bulunamadı — pazaryerinde kayıtlı tam adıyla arayın."); } else toast.error(r.error ?? "Marka araması hatası"); }
    catch (e) { toast.error(`Marka araması hatası: ${(e as Error).message}`); } finally { setBusy(false); }
  };
  return (
    <div className={cn("space-y-2 rounded-lg border p-3 text-sm", value ? "border-emerald-300 bg-emerald-50/40 dark:border-emerald-900 dark:bg-emerald-950/20" : "bg-card")}>
      <div className="flex flex-wrap items-center gap-2">
        {value ? <CheckCircle2 className="size-4 text-emerald-600" /> : <span className="size-4 rounded-full border-2 border-muted-foreground/40" />}
        <b className="truncate">{label}</b><span className="text-xs text-muted-foreground">{count} ürün</span>
        {value && <span className="ml-auto rounded bg-muted px-2 py-0.5 text-xs">→ {value.name}</span>}
      </div>
      <div className="flex gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} className="h-9 max-w-sm" placeholder="Pazaryeri markası ara" />
        <Button size="sm" variant="outline" onClick={search} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : "Ara"}</Button>
      </div>
      {hits.length > 0 && <div className="flex flex-wrap gap-1.5">{hits.slice(0, 8).map((b) => <button key={b.id} type="button" onClick={() => { onPick(b); setHits([]); }} className="rounded-full border bg-background px-2.5 py-0.5 text-xs hover:border-primary hover:bg-primary/5">{b.name}</button>)}</div>}
    </div>
  );
}
