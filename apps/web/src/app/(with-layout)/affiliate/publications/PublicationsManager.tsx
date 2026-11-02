"use client";
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Send, RefreshCw, Trash2, ExternalLink, CheckCircle2, AlertTriangle } from "lucide-react";
import type { AffiliatePublicationListRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { getAffiliatePublications, publishAffiliateToSite, unpublishAffiliateFromSite } from "../actions";
import { STATUS_LABEL } from "../shared";

export interface SiteOpt { id: string; name: string; storeUrl: string }
export interface ProductOpt { id: string; title: string; image: string | null; externalId: string; categoryName: string | null; brandName: string | null; status: string; ready: boolean }

const PUB_STATUS: Record<string, { label: string; cls: string }> = {
  published: { label: "Yayında", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  error: { label: "Hata", cls: "bg-red-500/10 text-red-700 dark:text-red-400" },
  removed: { label: "Kaldırıldı", cls: "bg-muted text-muted-foreground" },
};

/** Sitedeki ürünün yönetim (düzenle) bağlantısı. */
export const wooEditUrl = (storeUrl: string, id: number | null) => (id ? `${storeUrl.replace(/\/+$/, "")}/wp-admin/post.php?post=${id}&action=edit` : null);

export function PublicationsManager({ initialRows, sites, products }: { initialRows: AffiliatePublicationListRow[]; sites: SiteOpt[]; products: ProductOpt[] }) {
  const [rows, setRows] = React.useState(initialRows);
  const [open, setOpen] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const refresh = async () => { const r = await getAffiliatePublications(); if (r.ok && r.data) setRows(r.data); };

  const act = async (row: AffiliatePublicationListRow, kind: "update" | "remove") => {
    if (kind === "remove" && !window.confirm(`"${row.title}" ${row.channelName} sitesinden kaldırılsın mı? Ürün sitede çöpe taşınır.`)) return;
    setBusyId(row.id);
    try {
      const r = kind === "update" ? await publishAffiliateToSite(row.productId, row.channelId) : await unpublishAffiliateFromSite(row.productId, row.channelId);
      if (!r.ok) toast.error(r.error);
      else if (r.data && !r.data.ok) toast.error(r.data.error ?? "İşlem başarısız");
      else toast.success(kind === "update" ? "Sitede güncellendi." : "Siteden kaldırıldı (çöpte).");
      await refresh();
    } finally { setBusyId(null); }
  };

  const columns: SimpleColumn<AffiliatePublicationListRow>[] = [
    {
      id: "product", header: "Ürün", hideable: false, sortValue: (r) => r.title.toLocaleLowerCase("tr"),
      cell: (r) => (
        <Link href={`/affiliate/products/${r.productId}`} className="flex min-w-[240px] max-w-[420px] items-center gap-3 hover:underline">
          {r.image ? <img src={r.image} alt="" className="size-10 shrink-0 rounded border bg-white object-contain" loading="lazy" /> : <div className="size-10 shrink-0 rounded border bg-muted" />}
          <span className="line-clamp-2 text-sm font-medium">{r.title || r.externalId}</span>
        </Link>
      ),
    },
    { id: "site", header: "Site", sortValue: (r) => r.channelName, cell: (r) => <span className="whitespace-nowrap text-sm">{r.channelName}</span> },
    {
      id: "status", header: "Durum", sortValue: (r) => r.status,
      cell: (r) => {
        const s = PUB_STATUS[r.status] ?? PUB_STATUS.error;
        return <Badge variant="secondary" className={s.cls} title={r.lastError ?? undefined}>{s.label}</Badge>;
      },
    },
    { id: "error", header: "Son hata", defaultHidden: true, cell: (r) => <span className="line-clamp-2 max-w-[320px] text-xs text-destructive">{r.lastError ?? ""}</span> },
    { id: "published", header: "Son gönderim", sortValue: (r) => (r.publishedAt ? new Date(r.publishedAt).getTime() : 0), cell: (r) => <span className="whitespace-nowrap text-xs">{r.publishedAt ? new Date(r.publishedAt).toLocaleString("tr-TR") : "—"}</span> },
    {
      id: "actions", header: "", hideable: false,
      cell: (r) => {
        const edit = wooEditUrl(r.storeUrl, r.wooProductId);
        return (
          <div className="flex items-center justify-end gap-1">
            {edit && r.status !== "removed" && <a href={edit} target="_blank" rel="noopener noreferrer" title="Sitede düzenle" className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><ExternalLink className="size-4" /></a>}
            <Button variant="ghost" size="sm" title={r.status === "removed" ? "Yeniden yayınla" : "Sitede güncelle"} onClick={() => act(r, "update")} disabled={busyId === r.id}>
              {busyId === r.id ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            </Button>
            {r.status !== "removed" && <Button variant="ghost" size="sm" title="Siteden kaldır" className="text-destructive hover:text-destructive" onClick={() => act(r, "remove")} disabled={busyId === r.id}><Trash2 className="size-4" /></Button>}
          </div>
        );
      },
    },
  ];

  return (
    <>
      <SimpleGrid columns={columns} rows={rows} getRowId={(r) => r.id}
        searchText={(r) => `${r.title} ${r.externalId} ${r.channelName}`} searchPlaceholder="Ürün ya da site ara…"
        emptyText="Henüz yayın yok. “Ürünleri yayınla” ile bir siteye gönderin."
        toolbar={<Button onClick={() => setOpen(true)} disabled={!sites.length} title={sites.length ? undefined : "Önce Siteler'den bir WooCommerce sitesi bağlayın"}><Send className="size-4" /> Ürünleri yayınla</Button>} />
      {open && <PublishDialog sites={sites} products={products} published={rows} onClose={() => setOpen(false)} onDone={refresh} />}
    </>
  );
}

/** Site seç + ürün seç → sırayla gönder (her ürün ayrı istek; ilerleme ve sonuç satır satır). */
export function PublishDialog({ sites, products, published, onClose, onDone, presetProductIds }: {
  sites: SiteOpt[]; products: ProductOpt[]; published: AffiliatePublicationListRow[]; onClose: () => void; onDone: () => Promise<void>; presetProductIds?: string[];
}) {
  const [siteId, setSiteId] = React.useState(sites[0]?.id ?? "");
  const [q, setQ] = React.useState("");
  const [onlyNew, setOnlyNew] = React.useState(!presetProductIds);
  const [picked, setPicked] = React.useState<Set<string>>(new Set(presetProductIds ?? []));
  const [running, setRunning] = React.useState(false);
  const [results, setResults] = React.useState<Record<string, { ok: boolean; msg: string }>>({});
  const stop = React.useRef(false);

  const onSite = new Set(published.filter((p) => p.channelId === siteId && p.status === "published").map((p) => p.productId));
  const ql = q.toLocaleLowerCase("tr");
  const list = products.filter((p) => p.ready && (!onlyNew || !onSite.has(p.id))
    && (!ql || `${p.title} ${p.externalId} ${p.categoryName ?? ""} ${p.brandName ?? ""}`.toLocaleLowerCase("tr").includes(ql)));
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOn = list.length > 0 && list.every((p) => picked.has(p.id));

  const start = async () => {
    const ids = products.filter((p) => picked.has(p.id)).map((p) => p.id);
    if (!siteId || !ids.length) return;
    setRunning(true); stop.current = false; setResults({});
    let ok = 0;
    for (const id of ids) {
      if (stop.current) break;
      setResults((r) => ({ ...r, [id]: { ok: true, msg: "Gönderiliyor…" } }));
      try {
        const r = await publishAffiliateToSite(id, siteId);
        const res = r.ok ? r.data : undefined;
        if (res?.ok) { ok++; setResults((x) => ({ ...x, [id]: { ok: true, msg: res.created ? "Oluşturuldu" : "Güncellendi" } })); }
        else setResults((x) => ({ ...x, [id]: { ok: false, msg: (r.ok ? res?.error : r.error) ?? "Hata" } }));
      } catch { setResults((x) => ({ ...x, [id]: { ok: false, msg: "Bağlantı hatası" } })); }
    }
    setRunning(false);
    toast.success(`${ok}/${ids.length} ürün siteye gönderildi.`);
    await onDone();
  };

  return (
    <Modal open onClose={running ? () => {} : onClose} title="Ürünleri siteye yayınla" className="max-w-3xl">
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Site</Label>
            <select value={siteId} onChange={(e) => setSiteId(e.target.value)} disabled={running} className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm">
              {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Ürün ara</Label>
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ad, ASIN, kategori, marka…" disabled={running} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={allOn} disabled={running || !list.length}
            onChange={() => setPicked((s) => { const n = new Set(s); list.forEach((p) => (allOn ? n.delete(p.id) : n.add(p.id))); return n; })} /> Listedekilerin tümü</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} disabled={running} /> Yalnız bu sitede olmayanlar</label>
          <span className="ml-auto text-xs text-muted-foreground">{picked.size} ürün seçili</span>
        </div>
        <ul className="max-h-[46vh] divide-y overflow-auto rounded-md border">
          {list.map((p) => {
            const res = results[p.id];
            return (
              <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} disabled={running} aria-label={p.title} />
                {p.image ? <img src={p.image} alt="" className="size-9 shrink-0 rounded border bg-white object-contain" loading="lazy" /> : <div className="size-9 shrink-0 rounded border bg-muted" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">{p.title}</div>
                  <div className="truncate text-[11px] text-muted-foreground">{[p.brandName, p.categoryName, STATUS_LABEL[p.status]].filter(Boolean).join(" · ")}{onSite.has(p.id) ? " · bu sitede yayında" : ""}</div>
                </div>
                {res && <span className={`flex shrink-0 items-center gap-1 text-xs ${res.ok ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}`} title={res.msg}>
                  {res.msg === "Gönderiliyor…" ? <Loader2 className="size-3.5 animate-spin" /> : res.ok ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
                  <span className="max-w-[180px] truncate">{res.msg}</span>
                </span>}
              </li>
            );
          })}
          {!list.length && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Listelenecek ürün yok (bilgisi toplanmamış ürünler gönderilemez).</li>}
        </ul>
        <div className="flex justify-end gap-2">
          {running
            ? <Button variant="outline" onClick={() => { stop.current = true; }}>Durdur</Button>
            : <Button variant="outline" onClick={onClose}>Kapat</Button>}
          <Button onClick={start} disabled={running || !siteId || !picked.size}>
            {running ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} {picked.size} ürünü gönder
          </Button>
        </div>
      </div>
    </Modal>
  );
}
