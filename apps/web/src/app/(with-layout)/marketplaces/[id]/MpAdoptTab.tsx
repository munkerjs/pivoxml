"use client";
// Trendyol Devralma — mağaza aynası üzerinden (Trendyol'dan yeniden okuma GEREKMEZ, Trendyol'a hiçbir şey yazmaz):
// 1) panelde aynı barkodlu/SKU'lu kartı olanları bağla, 2) ad benzerliği önerilerini gözden geçir, 3) panelde olmayanları kart olarak al.
import React from "react";
import { toast } from "sonner";
import { ArrowRight, CheckCircle2, Link2, Loader2, PackagePlus, ScanSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { cn } from "@/lib/utils";
import { confirmDialog } from "@/lib/confirm";
import { matchStrongSuggestions } from "./storeActions";
import { adoptMpBatchAction, countMpAdoptableAction } from "./adoptActions";
import type { MpStoreView, useMpStore } from "./StoreProducts";

type Store = ReturnType<typeof useMpStore>;
const n = (v: number | undefined) => (v ?? 0).toLocaleString("tr-TR");

export function MpAdoptTab({ channelId, mpLabel, store, openStore }: { channelId: string; mpLabel: string; store: Store; openStore: (v: MpStoreView) => void }) {
  const s = store.ov?.summary;
  const [linking, setLinking] = React.useState(false);
  const [f, setF] = React.useState({ brand: "", category: "", inStock: true, onSale: false });
  const [count, setCount] = React.useState<number | null>(null);
  const [adopting, setAdopting] = React.useState(false);
  const [done, setDone] = React.useState(0);
  const stopRef = React.useRef(false);

  const filt = React.useMemo(() => ({ brand: f.brand || undefined, category: f.category || undefined, inStock: f.inStock, onSale: f.onSale }), [f]);
  React.useEffect(() => {
    let alive = true; setCount(null);
    countMpAdoptableAction(channelId, filt).then((r) => { if (alive) setCount(r.ok ? r.count ?? 0 : 0); }).catch(() => alive && setCount(0));
    return () => { alive = false; };
  }, [channelId, filt, store.tick]);

  const linkAll = async () => {
    const ok = await confirmDialog({ title: "Panelde kartı olanları bağla", text: `Barkodu ya da stok kodu panel kartıyla birebir tutan ürünler bağlanır. Bağlanınca paneldeki fiyat/stok ${mpLabel}'a gönderilir — fiyatlar farklıysa ${mpLabel}'daki fiyat değişir.`, confirmText: "Bağla" });
    if (!ok) return;
    setLinking(true);
    try {
      const r = await matchStrongSuggestions(channelId);
      if (!r.ok) toast.error(r.error ?? "Bağlanamadı");
      else toast.success(`${n(r.linked)} ürün bağlandı${r.failed ? ` · ${n(r.failed)} bağlanamadı` : ""}${r.sent ? ` · ${n(r.sent)} ürünün fiyat/stoğu gönderildi` : ""}`);
      store.reload();
    } catch (e) { toast.error(`Bağlanamadı: ${(e as Error).message}`); }
    finally { setLinking(false); }
  };

  const adopt = async () => {
    if (!count) return;
    const ok = await confirmDialog({
      title: `${n(count)} ürünü kart olarak al`,
      text: `Her ürün için panelde yeni bir ürün kartı açılır (ad, barkod, stok kodu, marka, kategori, görsel, KDV). Kart fiyatı ${mpLabel}'daki satış fiyatı, stoğu ${mpLabel}'daki stok olur. ${mpLabel}'a hiçbir şey gönderilmez; bundan sonra fiyat/stok panelden yönetilir.`,
      confirmText: "Kart olarak al",
    });
    if (!ok) return;
    setAdopting(true); setDone(0); stopRef.current = false;
    let total = 0;
    try {
      for (;;) {
        if (stopRef.current) { toast.info(`Durduruldu — ${n(total)} kart açıldı`); break; }
        const r = await adoptMpBatchAction(channelId, filt);
        if (!r.ok) { toast.error(r.error ?? "Devralma hatası"); break; }
        total += r.created ?? 0; setDone(total);
        if (!r.created || !r.remaining) { toast.success(`${n(total)} ürün kart olarak alındı`); break; }
      }
    } catch (e) { toast.error(`Devralma hatası: ${(e as Error).message}`); }
    setAdopting(false); store.reload();
  };

  const brandOpts = (store.ov?.summary.brands ?? []).map((b) => ({ value: b, label: b }));
  const catOpts = (store.ov?.summary.categories ?? []).map((c) => ({ value: c, label: c }));
  const linkedPct = s?.total ? Math.round((s.linked / s.total) * 100) : 0;

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="space-y-3 pt-6">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="text-sm text-muted-foreground">{mpLabel}&apos;daki ürünlerin panele bağlı olanı</div>
              <div className="text-3xl font-bold tabular-nums">%{linkedPct} <span className="text-base font-normal text-muted-foreground">({n(s?.linked)} / {n(s?.total)})</span></div>
            </div>
            <p className="max-w-md text-xs text-muted-foreground">Devralma, {mpLabel}&apos;da zaten satılan ürünleri panelden yönetilir hale getirir. Bu ekran {mpLabel}&apos;a ürün açmaz veya silmez.</p>
          </div>
          <div className="flex h-3 overflow-hidden rounded-full bg-muted">
            <div className="bg-emerald-500" style={{ width: `${s?.total ? (s.linked / s.total) * 100 : 0}%` }} title="Bağlı" />
            <div className="bg-sky-500" style={{ width: `${s?.total ? (s.pool / s.total) * 100 : 0}%` }} title="Panelde kartı var" />
            <div className="bg-amber-400" style={{ width: `${s?.total ? (s.none / s.total) * 100 : 0}%` }} title="Panelde yok" />
          </div>
          <div className="flex flex-wrap gap-4 text-xs">
            <Legend color="bg-emerald-500" label="Bağlı" value={s?.linked} />
            <Legend color="bg-sky-500" label="Panelde kartı var, bağlı değil" value={s?.pool} />
            <Legend color="bg-amber-400" label="Panelde yok" value={s?.none} />
          </div>
        </CardContent>
      </Card>

      <StepCard n={1} icon={Link2} done={!!s && s.pool === 0} title="Panelde kartı olanları bağla"
        text={`Barkodu ya da stok kodu panel kartıyla birebir aynı olan ${n(s?.pool)} ürün. Bağlanınca fiyat/stok panelden ${mpLabel}'a gider.`}>
        <Button onClick={linkAll} disabled={linking || !s?.pool}>{linking ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} {n(s?.pool)} ürünü bağla</Button>
        <Button variant="outline" onClick={() => openStore({ quick: "all", link: "pool", buybox: "" })} disabled={!s?.pool}>Önce listeye bak <ArrowRight className="size-4" /></Button>
      </StepCard>

      <StepCard n={2} icon={ScanSearch} title="Ad benzerliği önerilerini gözden geçir"
        text={`Barkodu tutmayan ama adı panel kartına benzeyen ürünler. Listede her satırda öneri görünür; doğruysa "…" menüsünden eşleştirin. Bunu 3. adımdan önce yapın, yoksa aynı ürün için ikinci kart açılır.`}>
        <Button variant="outline" onClick={() => openStore({ quick: "all", link: "none", buybox: "" })} disabled={!s?.none}>Panelde olmayanları listele <ArrowRight className="size-4" /></Button>
      </StepCard>

      <StepCard n={3} icon={PackagePlus} done={!!s && s.none === 0} title="Panelde olmayanları kart olarak al"
        text={`${mpLabel}'daki bilgilerle panelde yeni ürün kartı açılır ve bağlanır. Kart fiyatı = ${mpLabel} satış fiyatı, stok = ${mpLabel} stoğu; hiçbir fiyat değişmez.`}>
        <div className="w-full space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1"><Label className="text-xs">Marka</Label><SearchSelect options={brandOpts} value={f.brand} onChange={(v) => setF((x) => ({ ...x, brand: v }))} placeholder="Tüm markalar" allLabel="Tüm markalar" /></div>
            <div className="space-y-1"><Label className="text-xs">Kategori</Label><SearchSelect options={catOpts} value={f.category} onChange={(v) => setF((x) => ({ ...x, category: v }))} placeholder="Tüm kategoriler" allLabel="Tüm kategoriler" /></div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm"><Switch checked={f.inStock} onCheckedChange={(v) => setF((x) => ({ ...x, inStock: v }))} /> Yalnız stoktakiler</label>
            <label className="flex items-center gap-2 self-end pb-2 text-sm"><Switch checked={f.onSale} onCheckedChange={(v) => setF((x) => ({ ...x, onSale: v }))} /> Yalnız satıştakiler</label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {adopting ? (
              <>
                <Button variant="outline" onClick={() => { stopRef.current = true; }}>Durdur</Button>
                <span className="inline-flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> {n(done)} kart açıldı…</span>
              </>
            ) : (
              <Button onClick={adopt} disabled={!count}>
                <PackagePlus className="size-4" /> {count == null ? "Sayılıyor…" : `${n(count)} ürünü kart olarak al`}
              </Button>
            )}
          </div>
        </div>
      </StepCard>
    </div>
  );
}

function Legend({ color, label, value }: { color: string; label: string; value: number | undefined }) {
  return <span className="inline-flex items-center gap-1.5"><span className={cn("size-2.5 rounded-full", color)} />{label}: <b className="tabular-nums">{n(value)}</b></span>;
}

function StepCard({ n: no, icon: Icon, title, text, done, children }: { n: number; icon: React.ElementType; title: string; text: string; done?: boolean; children: React.ReactNode }) {
  return (
    <Card className={cn(done && "border-emerald-300 dark:border-emerald-900")}>
      <CardContent className="flex gap-4 pt-6">
        <div className={cn("flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold", done ? "bg-emerald-500 text-white" : "bg-primary/10 text-primary")}>
          {done ? <CheckCircle2 className="size-5" /> : no}
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <div className="flex items-center gap-2 font-semibold"><Icon className="size-4 text-muted-foreground" /> {title}</div>
            <p className="mt-1 text-sm text-muted-foreground">{text}</p>
          </div>
          <div className="flex flex-wrap gap-2">{children}</div>
        </div>
      </CardContent>
    </Card>
  );
}
