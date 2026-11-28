"use client";
// Toplu ürün açma: pazaryerinde olmayan kartları seç → panel kategorisi başına pazaryeri kategorisi + nitelikler, panel markası başına
// pazaryeri markası BİR KEZ eşlenir → kartlar sırayla gönderilir (publishToMarketplace, tek kartla aynı yol) → onay durumu sorgulanır.
import React from "react";
import { toast } from "sonner";
import { CheckCircle2, Clock, Loader2, Search, Send, XCircle } from "lucide-react";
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

  if (step === 1) return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{mpLabel}&apos;da olmayan (barkodlu ve görselli) panel kartları. Seçip aynı kategoriye/markaya tek seferde eşleyerek toplu açabilirsiniz.</p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-72"><Search className="absolute left-2 top-2.5 size-4 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()} placeholder="Ad, barkod ya da stok kodu" className="pl-8" /></div>
        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} /> Yalnız stoktakiler</label>
        <Button size="sm" variant="outline" onClick={load} disabled={loading}>{loading && <Loader2 className="size-4 animate-spin" />} Ara</Button>
        <span className="text-xs text-muted-foreground">{total.toLocaleString("tr-TR")} aday{total > (rows?.length ?? 0) ? ` · ilk ${rows?.length} gösteriliyor` : ""} · {sel.size} seçili (en çok {MAX})</span>
        <Button size="sm" className="ml-auto" onClick={toStep2} disabled={!sel.size}>Seçilenlerle devam ({sel.size})</Button>
      </div>
      <div className="max-h-[60vh] overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted/60 text-left text-xs text-muted-foreground"><tr>
            <th className="w-8 px-2 py-1.5"><input type="checkbox" checked={!!rows?.length && rows.slice(0, MAX).every((r) => sel.has(r.id))} onChange={(e) => setSel(e.target.checked ? new Set((rows ?? []).slice(0, MAX).map((r) => r.id)) : new Set())} /></th>
            <th className="px-2 py-1.5">Ürün</th><th className="px-2 py-1.5">Barkod</th><th className="px-2 py-1.5">Kategori</th><th className="px-2 py-1.5">Marka</th><th className="px-2 py-1.5 text-right">Stok</th>
          </tr></thead>
          <tbody>
            {(rows ?? []).map((r) => (
              <tr key={r.id} className="border-t">
                <td className="px-2 py-1"><input type="checkbox" checked={sel.has(r.id)} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) { if (n.size >= MAX) { toast.error(`En çok ${MAX} ürün`); return s; } n.add(r.id); } else n.delete(r.id); return n; })} /></td>
                <td className="px-2 py-1"><div className="flex items-center gap-2">{r.image && <img src={r.image} alt="" className="size-8 rounded object-cover" />}<span className="line-clamp-2">{r.name}</span></div></td>
                <td className="px-2 py-1 font-mono text-xs">{r.barcode}</td>
                <td className="px-2 py-1 text-xs">{r.category ?? "—"}</td>
                <td className="px-2 py-1 text-xs">{r.brand ?? "—"}</td>
                <td className="px-2 py-1 text-right tabular-nums">{r.stock}</td>
              </tr>
            ))}
            {rows && !rows.length && <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">Açılacak ürün yok.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );

  if (step === 2) return (
    <div className="space-y-4">
      <div className="flex items-center gap-2"><Button size="sm" variant="ghost" onClick={() => setStep(1)}>← Seçime dön</Button><span className="text-sm text-muted-foreground">{picked.length} ürün · {catKeys.length} kategori · {brandKeys.length} marka</span></div>
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Kategoriler ve nitelikler</h3>
        {catKeys.map((k) => <CategoryGroup key={k} channelId={channelId} label={k} count={picked.filter((r) => (r.category || NONE) === k).length} g={groups[k]} onCat={(c) => setCat(k, c)} onVal={(id, v) => setGroups((g) => ({ ...g, [k]: { ...g[k], vals: { ...g[k].vals, [id]: v } } }))} missing={groups[k] ? missing(groups[k]).map((a) => a.name) : []} />)}
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Markalar</h3>
        {brandKeys.map((k) => <BrandPick key={k} channelId={channelId} label={k} value={brands[k] ?? null} onPick={(b) => setBrands((x) => ({ ...x, [k]: b }))} />)}
      </section>
      <section className="flex flex-wrap items-end gap-3">
        <label className="text-xs">Kargo firması<select value={cargo} onChange={(e) => setCargo(e.target.value)} className="mt-1 block rounded-md border bg-background px-2 py-1.5 text-sm">
          {(cargoList.length ? cargoList : [{ id: 17, name: "Trendyol Express" }]).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
        <label className="text-xs">Pazaryeri kâr marjı (%)<Input value={markup} onChange={(e) => setMarkup(e.target.value)} className="mt-1 w-28" /></label>
        <Button onClick={send} disabled={!ready}><Send className="size-4" /> {picked.length} ürünü gönder</Button>
        {!ready && <span className="text-xs text-amber-700 dark:text-amber-400">Eksik eşleme var: kategori, zorunlu nitelik ya da marka.</span>}
      </section>
    </div>
  );

  const counts = Object.values(results).reduce((a, r) => ({ ...a, [r.state]: (a[r.state] ?? 0) + 1 }), {} as Record<string, number>);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant="secondary">Gönderildi {counts.sent ?? 0}</Badge><Badge variant="success">Onaylandı {counts.done ?? 0}</Badge>
        <Badge variant="destructive">Hata {(counts.error ?? 0) + (counts.failed ?? 0)}</Badge>
        {running && <Loader2 className="size-4 animate-spin" />}
        <Button size="sm" variant="outline" onClick={check} disabled={running || !counts.sent}>Onay durumunu sorgula</Button>
        <Button size="sm" variant="ghost" onClick={() => { setStep(1); setSel(new Set()); setResults({}); void load(); }} disabled={running}>Yeni seçim</Button>
      </div>
      <div className="divide-y rounded-md border text-sm">
        {picked.map((r) => { const s = results[r.id]; return (
          <div key={r.id} className="flex items-start gap-2 px-3 py-1.5">
            {s?.state === "done" ? <CheckCircle2 className="mt-0.5 size-4 text-emerald-600" /> : s?.state === "error" || s?.state === "failed" ? <XCircle className="mt-0.5 size-4 text-red-600" /> : s?.state === "sending" ? <Loader2 className="mt-0.5 size-4 animate-spin" /> : <Clock className="mt-0.5 size-4 text-muted-foreground" />}
            <div className="min-w-0"><div className="truncate">{r.name}</div>{s?.msg && <div className="text-xs text-red-600">{s.msg}</div>}</div>
            <span className="ml-auto shrink-0 text-xs text-muted-foreground">{{ wait: "Sırada", sending: "Gönderiliyor", sent: "Onay bekliyor", error: "Gönderilemedi", done: "Onaylandı", failed: "Reddedildi" }[s?.state ?? "wait"]}</span>
          </div>); })}
      </div>
    </div>
  );
}

function CategoryGroup({ channelId, label, count, g, onCat, onVal, missing }: { channelId: string; label: string; count: number; g?: Group; onCat: (c: MpCategory) => void; onVal: (id: number, v: string) => void; missing: string[] }) {
  const [q, setQ] = React.useState(label === NONE ? "" : label.split(/[>/]/).pop()!.trim());
  const [hits, setHits] = React.useState<MpCategory[]>([]); const [busy, setBusy] = React.useState(false);
  const search = async () => {
    if (!q.trim()) return; setBusy(true);
    try { const r = await searchMpCategories(channelId, q); if (r.ok) setHits((r.items ?? []).filter((c) => c.leaf)); else toast.error(r.error ?? "Kategori araması hatası"); }
    catch (e) { toast.error(`Kategori araması hatası: ${(e as Error).message}`); } finally { setBusy(false); }
  };
  const attrs = (g?.attrs ?? []).filter((a) => a.required || a.varianter);
  return (
    <div className={cn("space-y-2 rounded-md border p-3", g?.cat && !missing.length && "border-emerald-300 dark:border-emerald-800")}>
      <div className="flex flex-wrap items-center gap-2 text-sm"><b>{label}</b><span className="text-xs text-muted-foreground">{count} ürün</span>{g?.cat && <Badge variant="outline">→ {g.cat.path}</Badge>}</div>
      <div className="flex gap-2"><Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} placeholder="Pazaryeri kategorisi ara" className="max-w-sm" /><Button size="sm" variant="outline" onClick={search} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : "Ara"}</Button></div>
      {hits.length > 0 && <div className="max-h-40 overflow-auto rounded border text-xs">{hits.map((c) => <button key={c.id} type="button" onClick={() => { onCat(c); setHits([]); }} className="block w-full px-2 py-1 text-left hover:bg-muted">{c.path}</button>)}</div>}
      {g?.loading && <Loader2 className="size-4 animate-spin" />}
      {attrs.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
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

function BrandPick({ channelId, label, value, onPick }: { channelId: string; label: string; value: MpBrand | null; onPick: (b: MpBrand) => void }) {
  const [q, setQ] = React.useState(label === NOBRAND ? "" : label);
  const [hits, setHits] = React.useState<MpBrand[]>([]); const [busy, setBusy] = React.useState(false);
  const search = async () => {
    if (!q.trim()) return; setBusy(true);
    try { const r = await searchMpBrands(channelId, q); if (r.ok) { setHits(r.items ?? []); if (!(r.items ?? []).length) toast.info("Marka bulunamadı — pazaryerinde kayıtlı tam adıyla arayın."); } else toast.error(r.error ?? "Marka araması hatası"); }
    catch (e) { toast.error(`Marka araması hatası: ${(e as Error).message}`); } finally { setBusy(false); }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
      <b className="w-40 truncate">{label}</b>
      {value ? <Badge variant="outline">→ {value.name}</Badge> : null}
      <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} className="h-8 w-56" placeholder="Pazaryeri markası ara" />
      <Button size="sm" variant="outline" onClick={search} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : "Ara"}</Button>
      {hits.slice(0, 8).map((b) => <button key={b.id} type="button" onClick={() => { onPick(b); setHits([]); }} className="rounded border px-2 py-0.5 text-xs hover:bg-muted">{b.name}</button>)}
    </div>
  );
}
