"use client";
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ExternalLink, Loader2, Plus, RefreshCw, Sparkles, TrendingUp, X, CheckCircle2, AlertTriangle } from "lucide-react";
import type { AffiliateTrendItem } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { TREND_LISTS, type TrendDepartment, type TrendList } from "@/lib/affiliate/trends";
import type { TrendView } from "@/lib/affiliate/trendsRun";
import { importAffiliateLink, loadAffiliateTrendAction, loadAffiliateTrendDepartmentsAction } from "../actions";

type Market = { domain: string; name: string; needsScrapeDo: boolean };
const sel = "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";
const fmtN = (n: number | null) => (n == null ? "—" : n.toLocaleString("tr-TR"));

export function TrendsExplorer({ markets, defaultMarket, hasScrapeDo, hasTag }: { markets: Market[]; defaultMarket: string; hasScrapeDo: boolean; hasTag: boolean }) {
  const [market, setMarket] = React.useState(defaultMarket);
  const [list, setList] = React.useState<TrendList>("bestsellers");
  const [dept, setDept] = React.useState("");
  const [sub, setSub] = React.useState("");
  const [departments, setDepartments] = React.useState<TrendDepartment[] | null>(null);
  const [deptErr, setDeptErr] = React.useState<string | null>(null);
  const [view, setView] = React.useState<TrendView | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [kw, setKw] = React.useState<string | null>(null);
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [adding, setAdding] = React.useState(false);
  const m = markets.find((x) => x.domain === market);
  const blocked = !!m?.needsScrapeDo && !hasScrapeDo;
  const category = sub || dept;

  // Ülke değişince departmanları getir (7 gün önbellek; ilk seferde 1 sayfa).
  React.useEffect(() => {
    if (blocked) { setDepartments([]); return; }
    let live = true;
    setDepartments(null); setDeptErr(null); setDept(""); setSub("");
    loadAffiliateTrendDepartmentsAction(market).then((r) => {
      if (!live) return;
      if (r.ok) setDepartments(r.data ?? []); else { setDepartments([]); setDeptErr(r.error); }
    }).catch(() => { if (live) { setDepartments([]); setDeptErr("Kategoriler alınamadı."); } });
    return () => { live = false; };
  }, [market, blocked]);

  const load = React.useCallback(async (refresh = false) => {
    if (blocked) return;
    setLoading(true); setError(null); setKw(null); setPicked(new Set());
    try {
      const r = await loadAffiliateTrendAction(market, list, category, refresh);
      if (r.ok && r.data) {
        setView(r.data);
        if (refresh && r.data.cached) toast.info("Liste 15 dakikadan yeni; önbellekteki gösteriliyor.");
      } else { setView(null); setError(r.ok ? "Liste alınamadı." : r.error); }
    } catch { setError("Liste alınamadı."); }
    finally { setLoading(false); }
  }, [market, list, category, blocked]);

  React.useEffect(() => { if (departments !== null) void load(false); }, [load, departments]);

  const items = view?.snapshot.items ?? [];
  const isRoot = !category;
  const newSet = React.useMemo(() => new Set(view?.newAsins ?? []), [view]);
  const shown = React.useMemo(() => {
    if (!kw) return items;
    const words = kw.toLocaleLowerCase("tr-TR").split(" ");
    return items.filter((i) => { const t = (i.title ?? "").toLocaleLowerCase("tr-TR"); return words.every((w) => t.includes(w)); });
  }, [items, kw]);
  const addable = shown.filter((i) => !view?.existing[i.asin]);
  const toggle = (asin: string) => setPicked((s) => { const n = new Set(s); if (n.has(asin)) n.delete(asin); else n.add(asin); return n; });

  const columns: SimpleColumn<AffiliateTrendItem>[] = [
    {
      id: "pick", header: "", hideable: false, className: "w-8",
      cell: (r) => view?.existing[r.asin]
        ? <CheckCircle2 className="size-4 text-emerald-600" aria-label="Eklendi" />
        : <input type="checkbox" checked={picked.has(r.asin)} onChange={() => toggle(r.asin)} aria-label={`${r.title ?? r.asin} seç`} />,
    },
    { id: "rank", header: "Sıra", sortValue: (r) => r.rank, className: "tabular-nums w-14", cell: (r) => <span className="font-semibold">#{r.rank}</span> },
    ...(isRoot ? [{ id: "section", header: "Kategori", sortValue: (r: AffiliateTrendItem) => r.section ?? "", cell: (r: AffiliateTrendItem) => <span className="text-xs text-muted-foreground">{(r.section ?? "—").replace(/ Kategorisinde.*$| - .*$/i, "")}</span> }] : []),
    {
      id: "title", header: "Ürün", sortValue: (r) => r.title ?? "",
      cell: (r) => (
        <div className="flex min-w-[260px] max-w-[520px] items-center gap-3">
          {r.image
            // eslint-disable-next-line @next/next/no-img-element -- Amazon görseli (yalnız panelde önizleme)
            ? <img src={r.image} alt="" className="size-12 shrink-0 rounded border bg-white object-contain" loading="lazy" />
            : <div className="size-12 shrink-0 rounded border bg-muted" />}
          <div className="min-w-0">
            <div className="line-clamp-2 text-sm">{r.title ?? <span className="text-muted-foreground">Ad listede yok — eklenince toplanır</span>}</div>
            <a href={`https://www.${market}/dp/${r.asin}`} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground hover:text-foreground">
              {r.asin} <ExternalLink className="size-3" />
            </a>
          </div>
        </div>
      ),
    },
    { id: "ratings", header: "Değerlendirme", sortValue: (r) => r.ratings ?? -1, className: "tabular-nums text-right", headClassName: "text-right", cell: (r) => fmtN(r.ratings) },
    ...(list === "movers-and-shakers" ? [{ id: "pct", header: "Yükseliş", sortValue: (r: AffiliateTrendItem) => r.pctChange ?? -1, className: "tabular-nums text-right", headClassName: "text-right", cell: (r: AffiliateTrendItem) => r.pctChange == null ? "—" : <span className="font-medium text-emerald-700 dark:text-emerald-400">▲ %{r.pctChange.toLocaleString("tr-TR")}</span> }] : []),
    {
      id: "state", header: "Durum", sortValue: (r) => (view?.existing[r.asin] ? 2 : newSet.has(r.asin) ? 1 : 0),
      cell: (r) => (
        <div className="flex flex-wrap gap-1">
          {view?.existing[r.asin] && <Link href={`/affiliate/products/${view.existing[r.asin]}`}><Badge variant="success">Eklendi</Badge></Link>}
          {newSet.has(r.asin) && <Badge variant="outline" className="gap-1"><Sparkles className="size-3" /> Listeye yeni girdi</Badge>}
        </div>
      ),
    },
  ];

  const listMeta = TREND_LISTS.find((l) => l.id === list)!;
  const fetchedAt = view ? new Date(view.snapshot.fetchedAt) : null;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-3 py-4">
          <div className="grid gap-3 md:grid-cols-[minmax(0,200px)_auto_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-1.5">
              <Label htmlFor="trend-market">Ülke</Label>
              <select id="trend-market" value={market} onChange={(e) => setMarket(e.target.value)} className={sel} disabled={loading}>
                {markets.map((x) => <option key={x.domain} value={x.domain}>{x.name} ({x.domain})</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Liste</Label>
              <div className="flex rounded-md border p-0.5" role="radiogroup" aria-label="Liste">
                {TREND_LISTS.map((l) => (
                  <button key={l.id} type="button" role="radio" aria-checked={list === l.id} title={l.hint} disabled={loading}
                    onClick={() => setList(l.id)}
                    className={`whitespace-nowrap rounded px-3 py-1.5 text-sm transition ${list === l.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="trend-dept">Kategori</Label>
              <select id="trend-dept" value={dept} onChange={(e) => { setDept(e.target.value); setSub(""); }} className={sel} disabled={loading || departments === null}>
                <option value="">{departments === null ? "Kategoriler yükleniyor…" : "Tüm kategoriler"}</option>
                {(departments ?? []).map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="trend-sub">Alt kategori</Label>
              <select id="trend-sub" value={sub} onChange={(e) => setSub(e.target.value)} className={sel} disabled={loading || !dept || !(view?.subcategories.length || sub)}>
                <option value="">{dept ? "Tümü" : "Önce kategori seçin"}</option>
                {sub && !view?.subcategories.some((s) => s.slug === sub) && <option value={sub}>Seçili alt kategori</option>}
                {(dept ? view?.subcategories ?? [] : []).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>{listMeta.hint}</span>
            {fetchedAt && <span>Güncelleme: {fetchedAt.toLocaleString("tr-TR")}{view?.cached ? " (önbellekten — kredi harcanmadı)" : view?.snapshot.via === "scrapedo" ? " (scrape.do · 1 kredi)" : " (doğrudan · ücretsiz)"}</span>}
            <Button size="sm" variant="outline" className="ml-auto" onClick={() => load(true)} disabled={loading || blocked}>
              {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile
            </Button>
          </div>
          {deptErr && <p className="text-xs text-destructive">{deptErr}</p>}
          {blocked && (
            <p className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-2 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
              <span>{m?.name} sunucu isteklerine robot doğrulaması döndürüyor. Bu ülkenin listeleri için <Link href="/affiliate/platforms" className="underline">Platformlar</Link> sayfasından scrape.do anahtarı ekleyin.</span>
            </p>
          )}
        </CardContent>
      </Card>

      {error && <Card><CardContent className="py-6 text-sm text-destructive">{error}</CardContent></Card>}

      {view && !items.length && !loading && (
        <Card><CardContent className="space-y-2 py-8 text-center text-sm text-muted-foreground">
          <TrendingUp className="mx-auto size-7" />
          <p>Amazon bu kategoride şu an {list === "movers-and-shakers" ? "yükselen" : "listelenen"} ürün göstermiyor
            {list === "movers-and-shakers" ? " (Türkiye gibi küçük pazaryerlerinde sık olur)" : ""}.</p>
          {list !== "bestsellers" && <Button size="sm" variant="outline" onClick={() => setList("bestsellers")}>Çok Satanlar&apos;a bak</Button>}
        </CardContent></Card>
      )}

      {items.length > 0 && (
        <>
          {!!view?.keywords.length && (
            <Card>
              <CardContent className="space-y-2 py-3">
                <div className="flex items-center gap-2 text-sm font-semibold"><TrendingUp className="size-4" /> Bu listede öne çıkanlar</div>
                <div className="flex flex-wrap gap-1.5">
                  {view.keywords.map((k) => (
                    <button key={k.term} type="button" onClick={() => setKw(kw === k.term ? null : k.term)} aria-pressed={kw === k.term}
                      className={`rounded-full border px-2.5 py-0.5 text-xs transition ${kw === k.term ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                      {k.term} <span className="tabular-nums opacity-70">{k.count}</span>
                    </button>
                  ))}
                  {kw && <button type="button" onClick={() => setKw(null)} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><X className="size-3" /> Süzgeci kaldır</button>}
                </div>
                <p className="text-[11px] text-muted-foreground">Ürün adlarında en az iki üründe geçen kelimeler. Tıklayınca liste o kelimeye göre süzülür.</p>
              </CardContent>
            </Card>
          )}

          <SimpleGrid columns={columns} rows={shown} getRowId={(r) => r.asin}
            searchText={(r) => `${r.title ?? ""} ${r.asin} ${r.section ?? ""}`} searchPlaceholder="Listede ara…"
            emptyText="Bu süzgece uyan ürün yok."
            toolbar={
              <>
                <Button size="sm" variant="outline" disabled={!addable.length} onClick={() => setPicked(picked.size === addable.length ? new Set() : new Set(addable.map((i) => i.asin)))}>
                  {picked.size && picked.size === addable.length ? "Seçimi kaldır" : `Eklenmemişleri seç (${addable.length})`}
                </Button>
                <Button size="sm" disabled={!picked.size || !hasTag} onClick={() => setAdding(true)} title={hasTag ? undefined : "Önce Platformlar'dan Amazon Ortaklık kimliğinizi kaydedin"}>
                  <Plus className="size-4" /> Ürünlere ekle ({picked.size})
                </Button>
              </>
            } />
          {!hasTag && <p className="text-xs text-amber-700">Ürün eklemek için önce <Link href="/affiliate/platforms" className="underline">Platformlar</Link> sayfasından Amazon Ortaklık kimliğinizi kaydedin.</p>}
        </>
      )}

      {adding && <AddDialog market={market} asins={[...picked]} items={items} onClose={() => setAdding(false)} onDone={() => { setAdding(false); void load(false); }} />}
    </div>
  );
}

function AddDialog({ market, asins, items, onClose, onDone }: { market: string; asins: string[]; items: AffiliateTrendItem[]; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = React.useState(false);
  const [res, setRes] = React.useState<Record<string, { ok: boolean; msg: string }>>({});
  const stop = React.useRef(false);
  const title = (a: string) => items.find((i) => i.asin === a)?.title ?? a;
  const run = async () => {
    setBusy(true); stop.current = false;
    for (const a of asins) {
      if (stop.current) break;
      if (res[a]?.ok) continue;
      setRes((x) => ({ ...x, [a]: { ok: false, msg: "Toplanıyor…" } }));
      try {
        const r = await importAffiliateLink(`https://www.${market}/dp/${a}`);
        const d = r.ok ? r.data : undefined;
        setRes((x) => ({ ...x, [a]: r.ok && d?.ok ? { ok: true, msg: d.created === false ? "Zaten vardı, güncellendi" : "Eklendi" } : { ok: false, msg: (r.ok ? d?.error : r.error) ?? "Eklenemedi" } }));
      } catch { setRes((x) => ({ ...x, [a]: { ok: false, msg: "Bağlantı hatası" } })); }
    }
    setBusy(false);
  };
  const done = Object.values(res).filter((r) => r.ok).length;
  return (
    <Modal open onClose={busy ? () => {} : onClose} title="Trend ürünleri ekle" className="max-w-2xl">
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {asins.length} ürün sırayla toplanacak (başlık, görseller, özellikler, “Müşteriler diyor ki” özeti). Her ürün ayrı bir sayfa isteğidir;
          scrape.do kullanılan ülkelerde ürün başına 1 kredi harcanır.
        </p>
        <ul className="max-h-[50vh] space-y-1 overflow-y-auto text-sm">
          {asins.map((a) => (
            <li key={a} className="flex items-center gap-2 rounded border px-2 py-1">
              <span className="min-w-0 flex-1 truncate">{title(a)}</span>
              {res[a] && <span className={`shrink-0 text-xs ${res[a].ok ? "text-emerald-700" : res[a].msg === "Toplanıyor…" ? "text-muted-foreground" : "text-destructive"}`}>{res[a].msg}</span>}
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between gap-2 border-t pt-3">
          <span className="text-xs text-muted-foreground tabular-nums">{done} / {asins.length} eklendi</span>
          <div className="flex gap-2">
            {busy
              ? <Button variant="outline" onClick={() => { stop.current = true; }}>Durdur</Button>
              : <Button variant="outline" onClick={done ? onDone : onClose}>{done ? "Kapat" : "Vazgeç"}</Button>}
            {!busy && done < asins.length && <Button onClick={run}><Plus className="size-4" /> {Object.keys(res).length ? "Kalanları dene" : "Eklemeye başla"}</Button>}
          </div>
        </div>
      </div>
    </Modal>
  );
}
