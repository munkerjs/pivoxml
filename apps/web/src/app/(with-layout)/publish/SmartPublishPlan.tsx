"use client";
import React, { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Loader2, Wand2, FolderTree, Rocket, RefreshCw, Info } from "lucide-react";
import { buildPublishPlan, smartBulkPublish, type PublishPlan, type PlanCatNode } from "./planActions";
import type { MscMarginType } from "@velocity/db";
import type { PublishAttribute } from "../msc/[id]/publishActions";

type Opts = { marginType?: MscMarginType; marginValue?: number; taxClass?: string; featured?: boolean; attributes?: PublishAttribute[] };

/** Akıllı eşleştirme planı: seçili ürünlerin kendi kategori/markasından plan kur, düzenle (manuel + AI), onayla-yayınla. */
export function SmartPublishPlan({ channelId, selIds, opts, onDone }: {
  channelId: string; selIds: string[]; opts: Opts; onDone: () => void;
}) {
  const [plan, setPlan] = useState<PublishPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [aiBusy, setAiBusy] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<{ published: number; failed: number; createdCats?: number; createdBrands?: number; failures?: { id: string; reason: string }[] } | null>(null);

  const load = (useAi: boolean) => {
    (useAi ? setAiBusy : setLoading)(true); setErr("");
    buildPublishPlan(selIds, channelId, useAi).then((r) => {
      if (!r.ok || !r.plan) { setErr(r.error || "Plan oluşturulamadı."); return; }
      setPlan(r.plan);
    }).catch((e) => setErr((e as Error).message)).finally(() => (useAi ? setAiBusy : setLoading)(false));
  };
  useEffect(() => { load(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const renameCat = (key: string, name: string) => setPlan((p) => {
    if (!p) return p;
    const same = (a: string, b: string) => a.trim().toLocaleLowerCase("tr") === b.trim().toLocaleLowerCase("tr");
    let cats = p.categories.map((c) => c.key === key ? { ...c, name, existingId: same(name, c.name) ? c.existingId : null } : c);
    // Bir düğüm "yeni" olduysa (existingId=null), ALT AĞACI da yeni olmalı: alt kategoriler henüz
    // OLUŞMAMIŞ bir üstün altına eşleşemez (aksi halde eski dalda kalıp boş yeni üst açılırdı).
    const self = cats.find((c) => c.key === key);
    if (self && self.existingId === null) {
      const byParent = new Map<string | null, string[]>();
      for (const c of cats) { const a = byParent.get(c.parentKey) ?? []; a.push(c.key); byParent.set(c.parentKey, a); }
      const desc = new Set<string>();
      const walk = (k: string) => { for (const ch of byParent.get(k) ?? []) { desc.add(ch); walk(ch); } };
      walk(key);
      if (desc.size) cats = cats.map((c) => desc.has(c.key) ? { ...c, existingId: null } : c);
    }
    return { ...p, categories: cats };
  });
  const toggleBrand = (name: string) => setPlan((p) => p && ({ ...p, brands: p.brands.map((b) => b.name === name ? { ...b, create: !b.create } : b) }));

  const childrenOf = useMemo(() => {
    const m = new Map<string | null, PlanCatNode[]>();
    for (const c of plan?.categories ?? []) { const a = m.get(c.parentKey) ?? []; a.push(c); m.set(c.parentKey, a); }
    return m;
  }, [plan]);

  const newCats = plan?.categories.filter((c) => c.existingId === null).length ?? 0;
  const newBrands = plan?.brands.filter((b) => b.existingId === null && b.create).length ?? 0;

  const publish = async () => {
    if (!plan) return;
    setPublishing(true); setResult(null);
    try {
      const r = await smartBulkPublish(selIds, channelId, plan, opts);
      if (!r.ok) { toast.error(r.error || "Yayın başarısız."); return; }
      setResult(r);
      if (r.failed === 0) toast.success(`${r.published} ürün yayınlandı · ${r.createdCats ?? 0} kategori + ${r.createdBrands ?? 0} marka açıldı.`);
      else toast.warning(`${r.published} yayınlandı, ${r.failed} başarısız.`);
      onDone();
    } finally { setPublishing(false); }
  };

  if (loading) return <div className="flex items-center justify-center py-10 text-sm text-muted-foreground"><Loader2 className="mr-2 size-4 animate-spin" /> Plan oluşturuluyor…</div>;
  // Hata banner'ı YALNIZ hiç plan yokken tüm ekranı kaplar; plan varsa (AI/yeniden-yükleme hatası)
  // editör + tekrar-dene butonları görünür kalsın, hata satır-içi gösterilsin.
  if (err && !plan) return <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"><Info className="mt-0.5 size-4 shrink-0" /><span>{err}</span></div>;
  if (!plan) return null;

  const renderNode = (node: PlanCatNode, depth: number): React.ReactNode => (
    <div key={node.key}>
      <div className="flex items-center gap-2 py-0.5" style={{ paddingLeft: depth * 18 }}>
        {node.existingId === null
          ? <Badge variant="success" className="shrink-0 text-[10px]">+ yeni</Badge>
          : <Badge variant="secondary" className="shrink-0 text-[10px]">var</Badge>}
        <Input value={node.name} onChange={(e) => renameCat(node.key, e.target.value)} className="h-7 max-w-[300px] text-sm" />
      </div>
      {(childrenOf.get(node.key) ?? []).map((ch) => renderNode(ch, depth + 1))}
    </div>
  );

  return (
    <div className="space-y-4">
      {err && <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"><Info className="mt-0.5 size-3.5 shrink-0" /><span>{err} — mevcut plan korundu, tekrar deneyebilirsin.</span></div>}
      {result ? (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium text-emerald-600">{result.published} ürün yayınlandı · {result.createdCats ?? 0} kategori + {result.createdBrands ?? 0} marka açıldı</p>
          {result.failed > 0 && (
            <details className="mt-1"><summary className="cursor-pointer text-red-600">{result.failed} başarısız — sebepler</summary>
              <ul className="mt-1 max-h-40 space-y-0.5 overflow-auto text-xs text-muted-foreground">{result.failures?.slice(0, 40).map((f, i) => <li key={i}>• {f.reason}</li>)}</ul>
            </details>
          )}
          <p className="mt-2 text-xs text-muted-foreground">Kategorileri menüde göstermek için &quot;WordPress Menüsü&quot; kurucusunu kullanabilirsin.</p>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Seçili <strong>{plan.counts.products}</strong> ürünün kendi kategorisi/markası analiz edildi. Sitede olmayanlar <Badge variant="success" className="text-[10px]">+ yeni</Badge> olarak açılacak. İstersen adları düzenle ya da AI ile yeniden grupla.
          </p>

          {/* Kategoriler */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-sm font-medium"><FolderTree className="size-4" /> Açılacak Kategori Ağacı {newCats > 0 && <Badge variant="success" className="text-[10px]">{newCats} yeni</Badge>}</div>
              <div className="flex gap-1">
                <Button size="sm" variant="outline" onClick={() => load(false)} disabled={aiBusy || loading} title="Ürünün kendi yolundan yeniden kur"><RefreshCw className="size-3.5" /> Ürün yolundan</Button>
                <Button size="sm" variant="outline" onClick={() => load(true)} disabled={aiBusy || loading} title="AI ile grupla/adlandır">{aiBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} AI ile öner</Button>
              </div>
            </div>
            <div className="max-h-[38vh] overflow-auto rounded-md border p-2">
              {(childrenOf.get(null) ?? []).length === 0
                ? <p className="p-3 text-center text-sm text-muted-foreground">Ürünlerde kategori bilgisi yok — kategori atanmadan yayınlanır.</p>
                : (childrenOf.get(null) ?? []).map((n) => renderNode(n, 0))}
            </div>
          </div>

          {/* Markalar */}
          {plan.brands.length > 0 && (
            <div>
              <div className="mb-1 text-sm font-medium">Markalar {newBrands > 0 && <Badge variant="success" className="text-[10px]">{newBrands} yeni</Badge>}</div>
              <div className="flex flex-wrap gap-1.5 rounded-md border p-2">
                {plan.brands.map((b) => (
                  <button key={b.name} type="button"
                    onClick={() => b.existingId === null && toggleBrand(b.name)}
                    disabled={b.existingId !== null}
                    title={b.existingId !== null ? "Sistemde var — seçilecek" : (b.create ? "Yeni açılacak (kapatmak için tıkla)" : "Açılmayacak (açmak için tıkla)")}
                    className={`rounded-full border px-2.5 py-1 text-xs transition ${
                      b.existingId !== null ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300"
                      : b.create ? "border-primary bg-primary text-primary-foreground"
                      : "text-muted-foreground line-through"}`}>
                    {b.name} {b.existingId !== null ? "· var" : b.create ? "· + yeni" : "· açılmaz"}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Sistemde olanlar otomatik seçilir. Yeni olanlar açılacak — istemediğin markaya tıklayıp kapatabilirsin.</p>
            </div>
          )}

          <div className="rounded-md bg-muted/40 p-2 text-center text-xs text-muted-foreground">
            {plan.counts.products} ürün · {newCats} yeni kategori · {newBrands} yeni marka açılacak; her ürün <strong>kendi</strong> kategori + markasına yayınlanacak.
          </div>

          <Button onClick={publish} disabled={publishing} className="w-full" size="lg">
            {publishing ? <Loader2 className="size-4 animate-spin" /> : <Rocket className="size-4" />} Onayla ve Yayınla ({selIds.length} ürün)
          </Button>
        </>
      )}
    </div>
  );
}
