"use client";
// Platform Feedleri listesi: arama+sıralamalı tablo, URL kopyala, şimdi üret, sil + "Yeni Feed" modalı.
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Copy, Trash2, RefreshCw, Rss, Settings2 } from "lucide-react";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { copyToClipboard } from "@/lib/clipboard";
import { FEED_PLATFORMS, platformFile, platformLabel } from "@/lib/siteFeeds/platform";
import { createPlatformFeedAction, deletePlatformFeedAction, runPlatformFeedAction } from "./actions";

export interface FeedListItem {
  id: string; channelId: string; channelName: string; name: string; platform: string; token: string; enabled: boolean;
  generatedAt: string | null; error: string | null; items: number; bytes: number;
}
const when = (v: string | null) => (v ? new Date(v).toLocaleString("tr-TR") : "—");
export const feedUrl = (origin: string, token: string, platform: string) => `${origin}/api/feeds/${token}/${platformFile(platform)}`;

export function PlatformFeedsClient({ feeds, sites, initialSite }: { feeds: FeedListItem[]; sites: { id: string; name: string }[]; initialSite: string }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [site, setSite] = React.useState(initialSite);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const rows = site ? feeds.filter((f) => f.channelId === site) : feeds;

  const copy = async (f: FeedListItem) => {
    if (await copyToClipboard(feedUrl(origin, f.token, f.platform))) toast.success("Feed adresi kopyalandı");
    else toast.error("Kopyalanamadı — Yönet ekranından adresi elle kopyalayın");
  };
  const del = async (f: FeedListItem) => {
    if (!(await confirmDialog({ title: "Feed'i sil", text: `"${f.name}" silinsin mi? Platformlara verdiğiniz adres çalışmaz olur.`, danger: true, confirmText: "Sil" }))) return;
    const r = await deletePlatformFeedAction(f.id);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("Feed silindi"); router.refresh();
  };
  const gen = async (f: FeedListItem) => {
    setBusy(f.id);
    const r = await runPlatformFeedAction(f.id, "generate");
    setBusy(null);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(r.queued ? "Üretim sıraya alındı — 1 dk içinde güncellenir" : "Zaten sırada / çalışıyor");
  };

  const columns: SimpleColumn<FeedListItem>[] = [
    { id: "name", header: "Feed", sortValue: (f) => f.name, cell: (f) => (
      <div className="min-w-0">
        <Link href={`/tools/platform-feeds/${f.id}`} className="font-medium hover:underline">{f.name}</Link>
        {f.error && <div className="truncate text-xs text-destructive">{f.error}</div>}
      </div>
    ) },
    { id: "site", header: "Site", sortValue: (f) => f.channelName, cell: (f) => f.channelName },
    { id: "platform", header: "Platform", sortValue: (f) => f.platform, cell: (f) => <Badge variant="outline">{platformLabel(f.platform)}</Badge> },
    { id: "status", header: "Durum", sortValue: (f) => (f.enabled ? 1 : 0), cell: (f) => (f.enabled ? <Badge variant="success">Açık</Badge> : <Badge variant="secondary">Kapalı</Badge>) },
    { id: "items", header: "Ürün", sortValue: (f) => f.items, cell: (f) => <span className="tabular-nums">{f.items.toLocaleString("tr-TR")}</span>, className: "text-right", headClassName: "text-right" },
    { id: "gen", header: "Son üretim", sortValue: (f) => f.generatedAt ?? "", cell: (f) => <span className="text-xs text-muted-foreground">{when(f.generatedAt)}</span> },
    { id: "act", header: "", cell: (f) => (
      <div className="flex justify-end gap-1.5">
        <Button variant="outline" size="sm" onClick={() => copy(f)} disabled={!f.enabled}><Copy className="size-3.5" /> URL</Button>
        <Button variant="outline" size="sm" disabled={busy === f.id || !f.enabled} onClick={() => gen(f)}><RefreshCw className={`size-3.5 ${busy === f.id ? "animate-spin" : ""}`} /> Üret</Button>
        <Button asChild variant="outline" size="sm"><Link href={`/tools/platform-feeds/${f.id}`}><Settings2 className="size-3.5" /> Yönet</Link></Button>
        <Button variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => del(f)}><Trash2 className="size-4" /></Button>
      </div>
    ) },
  ];

  if (!feeds.length) return (
    <div className="rounded-lg border border-dashed py-14 text-center">
      <Rss className="mx-auto mb-3 size-8 text-muted-foreground" />
      <p className="font-medium">Henüz platform feed'i yok</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Bir site ve platform seçin; ürünler siteden okunup feed otomatik üretilir. Ardından filtre ve kuralları ayarlayabilirsiniz.</p>
      <Button className="mt-4" onClick={() => setOpen(true)} disabled={!sites.length}><Plus className="size-4" /> Yeni Feed</Button>
      {!sites.length && <p className="mt-2 text-xs text-muted-foreground">Önce bir WooCommerce sitesi bağlayın.</p>}
      <CreateFeedModal open={open} onClose={() => setOpen(false)} sites={sites} />
    </div>
  );

  return (
    <>
      <SimpleGrid columns={columns} rows={rows} getRowId={(f) => f.id} searchText={(f) => `${f.name} ${f.channelName} ${platformLabel(f.platform)}`} searchPlaceholder="Feed ara…"
        onRowDoubleClick={(f) => router.push(`/tools/platform-feeds/${f.id}`)}
        toolbar={<>
          <select value={site} onChange={(e) => setSite(e.target.value)} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">Tüm siteler</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <Button onClick={() => setOpen(true)}><Plus className="size-4" /> Yeni Feed</Button>
        </>} emptyText="Bu sitede feed yok." />
      <CreateFeedModal open={open} onClose={() => setOpen(false)} sites={sites} defaultSite={site} />
    </>
  );
}

function CreateFeedModal({ open, onClose, sites, defaultSite = "" }: { open: boolean; onClose: () => void; sites: { id: string; name: string }[]; defaultSite?: string }) {
  const router = useRouter();
  const [siteId, setSiteId] = React.useState(defaultSite || sites[0]?.id || "");
  const [platform, setPlatform] = React.useState<string>("google");
  const [name, setName] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => { if (open) setSiteId(defaultSite || sites[0]?.id || ""); }, [open, defaultSite, sites]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const r = await createPlatformFeedAction({ channelId: siteId, name, platform });
    setSaving(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("Feed oluşturuldu — ürünler siteden okunuyor");
    onClose(); setName("");
    router.push(`/tools/platform-feeds/${r.id}`);
  };
  return (
    <Modal open={open} onClose={onClose} title="Yeni Platform Feed'i" className="max-w-xl">
      <form onSubmit={submit} className="space-y-4">
        <label className="block space-y-1.5 text-sm">
          <span className="font-medium">Site</span>
          <select value={siteId} onChange={(e) => setSiteId(e.target.value)} required className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm">
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <div className="space-y-1.5 text-sm">
          <span className="font-medium">Platform</span>
          <div className="grid gap-2">
            {FEED_PLATFORMS.map((p) => (
              <label key={p.key} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${platform === p.key ? "border-primary bg-primary/5" : ""}`}>
                <input type="radio" name="platform" value={p.key} checked={platform === p.key} onChange={() => setPlatform(p.key)} className="mt-1" />
                <span><span className="block font-medium">{p.label}</span><span className="block text-xs text-muted-foreground">{p.hint}</span></span>
              </label>
            ))}
          </div>
        </div>
        <label className="block space-y-1.5 text-sm">
          <span className="font-medium">Feed adı <span className="font-normal text-muted-foreground">(boşsa site + platform)</span></span>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ör. Google — yalnız stoktakiler" />
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Vazgeç</Button>
          <Button type="submit" disabled={saving || !siteId}>{saving ? "Oluşturuluyor…" : "Oluştur"}</Button>
        </div>
      </form>
    </Modal>
  );
}
