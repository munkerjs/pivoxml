"use client";
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Sparkles, CheckCircle2, AlertTriangle, Globe, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { CONTENT_LANGS } from "@/lib/affiliate/content";
import { generateAffiliateContentAction, setAffiliateSiteLangAction, setAffiliateSiteTagsAction } from "../actions";

interface Prod { id: string; title: string; image: string | null; externalId: string; categoryName: string | null; brandName: string | null; defaultLang: string; hasInsights: boolean; savedReviews: number }
interface Idx { productId: string; lang: string; kind: string; edited: boolean }
interface Site { id: string; name: string; lang: string; tags: Record<string, string> }
type Kind = "page" | "youtube";

const langLabel = (c: string) => CONTENT_LANGS.find((l) => l.code === c)?.label ?? c;

export function ContentsManager({ products, index, sites }: { products: Prod[]; index: Idx[]; sites: Site[] }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const byProduct = React.useMemo(() => {
    const m = new Map<string, Idx[]>();
    for (const i of index) m.set(i.productId, [...(m.get(i.productId) ?? []), i]);
    return m;
  }, [index]);

  const columns: SimpleColumn<Prod>[] = [
    {
      id: "product", header: "Ürün", hideable: false, sortValue: (r) => r.title.toLocaleLowerCase("tr"),
      cell: (r) => (
        <Link href={`/affiliate/products/${r.id}#icerik`} className="flex min-w-[240px] max-w-[440px] items-center gap-3 hover:underline">
          {r.image ? <img src={r.image} alt="" className="size-10 shrink-0 rounded border bg-white object-contain" loading="lazy" /> : <div className="size-10 shrink-0 rounded border bg-muted" />}
          <span className="line-clamp-2 text-sm font-medium">{r.title}</span>
        </Link>
      ),
    },
    {
      id: "source", header: "Kaynak veri", sortValue: (r) => (r.hasInsights ? 1000 : 0) + r.savedReviews,
      cell: (r) => <span className="whitespace-nowrap text-xs text-muted-foreground">{r.hasInsights ? "AI özeti · " : ""}{r.savedReviews} yorum</span>,
    },
    {
      id: "page", header: "Site içeriği", sortValue: (r) => (byProduct.get(r.id) ?? []).filter((i) => i.kind === "page").length,
      cell: (r) => <LangBadges items={(byProduct.get(r.id) ?? []).filter((i) => i.kind === "page")} />,
    },
    {
      id: "youtube", header: "YouTube", sortValue: (r) => (byProduct.get(r.id) ?? []).filter((i) => i.kind === "youtube").length,
      cell: (r) => <LangBadges items={(byProduct.get(r.id) ?? []).filter((i) => i.kind === "youtube")} />,
    },
  ];

  return (
    <div className="space-y-5">
      {sites.length > 0 && <SiteLangs sites={sites} />}
      <SimpleGrid columns={columns} rows={products} getRowId={(r) => r.id}
        searchText={(r) => `${r.title} ${r.externalId} ${r.brandName ?? ""} ${r.categoryName ?? ""}`} searchPlaceholder="Ürün ara…"
        emptyText="İçerik üretilecek ürün yok (önce ürün ekleyip bilgisini toplayın)."
        toolbar={<Button onClick={() => setOpen(true)} disabled={!products.length}><Sparkles className="size-4" /> Toplu içerik üret</Button>} />
      {open && <BulkGenerate products={products} byProduct={byProduct} sites={sites} onClose={() => setOpen(false)} onDone={() => router.refresh()} />}
    </div>
  );
}

function LangBadges({ items }: { items: Idx[] }) {
  if (!items.length) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((i) => (
        <Badge key={i.lang} variant="secondary" title={i.edited ? "Elle düzenlendi" : "AI üretimi"} className="gap-1">
          {i.lang.toUpperCase()}{i.edited && <PenLine className="size-3" />}
        </Badge>
      ))}
    </div>
  );
}

/** Her sitenin içerik dili: yayında o dildeki içerik gider (yoksa ürünün pazaryeri dili). */
function SiteLangs({ sites }: { sites: Site[] }) {
  const [vals, setVals] = React.useState<Record<string, string>>(Object.fromEntries(sites.map((s) => [s.id, s.lang])));
  const save = async (id: string, lang: string) => {
    setVals((v) => ({ ...v, [id]: lang }));
    const r = await setAffiliateSiteLangAction(id, lang);
    if (!r.ok) toast.error(r.error); else toast.success("Site dili kaydedildi.");
  };
  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div className="flex items-center gap-2 text-sm font-semibold"><Globe className="size-4" /> Site ayarları: içerik dili + takip kimlikleri</div>
        <p className="text-xs text-muted-foreground">Ürün bir siteye gönderilirken o sitenin dilindeki içerik kullanılır (seçilmemişse ürünün Amazon ülkesinin dili). Her site için Amazon&apos;da ayrı takip kimliği açarsanız (ör. <span className="font-mono">kahvesitesi-20</span>) Amazon raporunda sitelerin kazancı ayrı görünür; her satıra <span className="font-mono">amazon.com=kimlik-20</span> yazın. Boşsa ülke ya da genel kimlik kullanılır.</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {sites.map((s) => (
            <div key={s.id} className="space-y-2 rounded-md border px-3 py-2 text-sm">
              <label className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">{s.name}</span>
                <select value={vals[s.id] ?? ""} onChange={(e) => save(s.id, e.target.value)} className="h-8 rounded-md border border-input bg-transparent px-2 text-sm">
                  <option value="" disabled>Pazaryeri dili</option>
                  {CONTENT_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                </select>
              </label>
              <SiteTags site={s} />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function SiteTags({ site }: { site: Site }) {
  const [text, setText] = React.useState(Object.entries(site.tags).map(([d, t]) => `${d}=${t}`).join("\n"));
  const [saving, setSaving] = React.useState(false);
  const save = async () => {
    const tags: Record<string, string> = {};
    for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) { const [d, t] = line.split("="); tags[(d ?? "").trim()] = (t ?? "").trim(); }
    setSaving(true);
    const r = await setAffiliateSiteTagsAction(site.id, tags).finally(() => setSaving(false));
    if (!r.ok) toast.error(r.error); else toast.success("Takip kimlikleri kaydedildi. Sitedeki ürünler güncellenince linklere yansır.");
  };
  return (
    <div className="flex items-start gap-2">
      <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="amazon.com=kahvesitesi-20" className="min-h-[52px] w-full rounded-md border border-input bg-transparent px-2 py-1 font-mono text-xs" />
      <Button size="sm" variant="outline" onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : "Kaydet"}</Button>
    </div>
  );
}

function BulkGenerate({ products, byProduct, sites, onClose, onDone }: { products: Prod[]; byProduct: Map<string, Idx[]>; sites: Site[]; onClose: () => void; onDone: () => void }) {
  const siteLangs = [...new Set(sites.map((s) => s.lang).filter(Boolean))];
  const [lang, setLang] = React.useState(siteLangs[0] ?? "auto");
  const [kinds, setKinds] = React.useState<Record<Kind, boolean>>({ page: true, youtube: false });
  const [onlyMissing, setOnlyMissing] = React.useState(true);
  const [q, setQ] = React.useState("");
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [running, setRunning] = React.useState(false);
  const [results, setResults] = React.useState<Record<string, { ok: boolean; msg: string }>>({});
  const stop = React.useRef(false);

  const langOf = (p: Prod) => (lang === "auto" ? p.defaultLang : lang);
  const has = (p: Prod, k: Kind) => (byProduct.get(p.id) ?? []).some((i) => i.kind === k && i.lang === langOf(p));
  const ql = q.toLocaleLowerCase("tr");
  const list = products.filter((p) => (!onlyMissing || (kinds.page && !has(p, "page")) || (kinds.youtube && !has(p, "youtube")))
    && (!ql || `${p.title} ${p.brandName ?? ""} ${p.categoryName ?? ""}`.toLocaleLowerCase("tr").includes(ql)));
  const allOn = list.length > 0 && list.every((p) => picked.has(p.id));
  const selKinds = (Object.keys(kinds) as Kind[]).filter((k) => kinds[k]);

  const start = async () => {
    const ids = products.filter((p) => picked.has(p.id));
    if (!ids.length || !selKinds.length) return;
    setRunning(true); stop.current = false; setResults({});
    let ok = 0, total = 0;
    for (const p of ids) {
      for (const k of selKinds) {
        if (stop.current) break;
        if (onlyMissing && has(p, k)) continue;
        total++;
        const key = `${p.id}:${k}`;
        setResults((r) => ({ ...r, [key]: { ok: true, msg: "Üretiliyor…" } }));
        try {
          const r = await generateAffiliateContentAction(p.id, langOf(p), k);
          const res = r.ok ? r.data : undefined;
          if (res?.ok) { ok++; setResults((x) => ({ ...x, [key]: { ok: true, msg: "Hazır" } })); }
          else setResults((x) => ({ ...x, [key]: { ok: false, msg: (r.ok ? res?.error : r.error) ?? "Hata" } }));
        } catch { setResults((x) => ({ ...x, [key]: { ok: false, msg: "Bağlantı hatası" } })); }
      }
    }
    setRunning(false);
    toast.success(`${ok}/${total} içerik üretildi.`);
    onDone();
  };

  return (
    <Modal open onClose={running ? () => {} : onClose} title="Toplu içerik üret" className="max-w-3xl">
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label>Dil</Label>
            <select value={lang} onChange={(e) => setLang(e.target.value)} disabled={running} className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm">
              <option value="auto">Ürünün pazaryeri dili</option>
              {CONTENT_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}{siteLangs.includes(l.code) ? " (site dili)" : ""}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>İçerik</Label>
            <div className="flex h-9 items-center gap-3 text-sm">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={kinds.page} disabled={running} onChange={(e) => setKinds((k) => ({ ...k, page: e.target.checked }))} /> Site</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={kinds.youtube} disabled={running} onChange={(e) => setKinds((k) => ({ ...k, youtube: e.target.checked }))} /> YouTube</label>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Ürün ara</Label>
            <Input value={q} onChange={(e) => setQ(e.target.value)} disabled={running} placeholder="Ad, marka, kategori…" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={allOn} disabled={running || !list.length}
            onChange={() => setPicked((s) => { const n = new Set(s); list.forEach((p) => (allOn ? n.delete(p.id) : n.add(p.id))); return n; })} /> Listedekilerin tümü</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={onlyMissing} disabled={running} onChange={(e) => setOnlyMissing(e.target.checked)} /> Yalnız içeriği olmayanlar</label>
          <span className="ml-auto text-xs text-muted-foreground">{picked.size} ürün · her içerik 1 AI isteği</span>
        </div>
        <ul className="max-h-[46vh] divide-y overflow-auto rounded-md border">
          {list.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2">
              <input type="checkbox" checked={picked.has(p.id)} disabled={running} aria-label={p.title}
                onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })} />
              {p.image ? <img src={p.image} alt="" className="size-9 shrink-0 rounded border bg-white object-contain" loading="lazy" /> : <div className="size-9 shrink-0 rounded border bg-muted" />}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">{p.title}</div>
                <div className="text-[11px] text-muted-foreground">{langLabel(langOf(p))}{!p.hasInsights && !p.savedReviews ? " · yorum verisi yok (yalnız özellik/teknik bilgiden yazılır)" : ""}</div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5">
                {selKinds.map((k) => {
                  const res = results[`${p.id}:${k}`];
                  if (!res) return null;
                  return <span key={k} className={`flex items-center gap-1 text-xs ${res.ok ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}`} title={res.msg}>
                    {res.msg === "Üretiliyor…" ? <Loader2 className="size-3.5 animate-spin" /> : res.ok ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
                    <span className="max-w-[200px] truncate">{k === "page" ? "Site" : "YouTube"}: {res.msg}</span>
                  </span>;
                })}
              </div>
            </li>
          ))}
          {!list.length && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Listelenecek ürün yok.</li>}
        </ul>
        <div className="flex justify-end gap-2">
          {running ? <Button variant="outline" onClick={() => { stop.current = true; }}>Durdur</Button> : <Button variant="outline" onClick={onClose}>Kapat</Button>}
          <Button onClick={start} disabled={running || !picked.size || !selKinds.length}>
            {running ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Üret
          </Button>
        </div>
      </div>
    </Modal>
  );
}
