"use client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Plus, Store, PackageSearch, ArrowLeft, Link2, Loader2, RefreshCw, CheckCircle2, DownloadCloud } from "lucide-react";
import type { ChannelPurpose } from "@velocity/db";
import type { ChannelRow } from "@velocity/db";
import { DataGrid, type RowAction } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { fetchChannelsPage, deleteChannels } from "./actions";
import { ChannelForm } from "./ChannelForm";
import { getSiteVersionsAction, updateSitePartAction, type SiteVersion } from "./siteVersionActions";

const AUTH_LABEL: Record<string, string> = { app_password: "Application Password", rest_api: "REST API Anahtarı" };
const PLATFORM_LABEL: Record<string, string> = { woocommerce: "WooCommerce", smartstore: "SmartStore" };
const fmtDate = (d: Date | string | null) => (d ? new Date(d).toLocaleString("tr-TR") : "—");

export function ChannelsGrid({ affiliateOn = false }: { affiliateOn?: boolean }) {
  const router = useRouter();
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState<ChannelRow | null>(null);
  const [createMode, setCreateMode] = useState<null | "choose" | "new" | "existing" | "affiliate">(null);
  const reload = () => setReloadKey((k) => k + 1);
  // Eklenti / tema sürümleri: sayfadaki siteler için arka planda (site başına ≤15 sn), sonra satırdan tek tıkla güncelleme.
  const [versions, setVersions] = useState<Record<string, SiteVersion | "loading">>({});
  const [updating, setUpdating] = useState<Record<string, "plugin" | "theme" | undefined>>({});
  const loadVersions = React.useCallback((ids: string[]) => {
    if (!ids.length) return;
    setVersions((v) => ({ ...v, ...Object.fromEntries(ids.map((id) => [id, "loading" as const])) }));
    getSiteVersionsAction(ids).then((r) => setVersions((v) => ({ ...v, ...r })))
      .catch(() => setVersions((v) => ({ ...v, ...Object.fromEntries(ids.map((id) => [id, { ok: false, error: "Sürüm okunamadı.", manageable: false, plugin: null, latestPlugin: "", pluginOld: false, themeName: null, themeSlug: null, theme: null, latestTheme: null, themeOld: false } as SiteVersion])) })));
  }, []);
  const pageIds = React.useRef<string[]>([]);
  const fetcher = React.useCallback(async (q: Parameters<typeof fetchChannelsPage>[0]) => {
    const r = await fetchChannelsPage(q);
    pageIds.current = r.rows.filter((c) => c.type === "woocommerce").map((c) => c.id);
    loadVersions(pageIds.current);
    return r;
  }, [loadVersions]);
  const update = React.useCallback(async (c: ChannelRow, part: "plugin" | "theme") => {
    const v = versions[c.id];
    const what = part === "plugin" ? `Velocity eklentisi ${v && v !== "loading" ? v.latestPlugin : ""}` : `${v && v !== "loading" ? v.themeName ?? "Tema" : "Tema"} ${v && v !== "loading" ? v.latestTheme ?? "" : ""}`;
    if (!(await confirmDialog({ title: `${c.name} güncellensin mi?`, text: `${what} sürümüne güncellenir. Birkaç saniye – 1 dakika sürebilir; site bu sırada açık kalır.`, confirmText: "Güncelle" }))) return;
    setUpdating((u) => ({ ...u, [c.id]: part }));
    try {
      const r = await updateSitePartAction(c.id, part);
      if (r.version) setVersions((x) => ({ ...x, [c.id]: r.version! }));
      if (r.ok) toast.success(`${c.name}: ${part === "plugin" ? "eklenti" : "tema"} güncellendi.`); else toast.error(`${c.name}: ${r.error}`);
    } catch { toast.error("Güncellenemedi."); }
    finally { setUpdating((u) => ({ ...u, [c.id]: undefined })); }
  }, [versions]);
  // Affiliate sitesi bu listede görünmez → kayıttan sonra kendi sayfasına yönlendir.
  const afterSave = (saved?: { id: string; purpose: ChannelPurpose }) => {
    if (saved?.purpose === "affiliate") { toast.info("Affiliate sitesi Affiliate Marketing > Siteler altında yönetilir."); router.push("/affiliate/sites"); return; }
    reload();
  };

  const columns = useMemo<ColumnDef<ChannelRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Site Adı", cell: ({ row }) => <Link href={`/channels/${row.original.id}`} className="font-medium text-foreground hover:underline">{row.original.name}</Link> },
    { accessorKey: "type", header: "Tür", enableSorting: false, cell: ({ row }) => <Badge variant="secondary">{PLATFORM_LABEL[row.original.type] ?? row.original.type}</Badge> },
    { accessorKey: "storeUrl", header: "Mağaza URL", enableSorting: false, cell: ({ getValue }) => <span className="break-all font-mono text-xs text-muted-foreground">{(getValue() as string) || "—"}</span> },
    { accessorKey: "authMethod", header: "Kimlik", enableSorting: false, cell: ({ row }) => row.original.type === "smartstore" ? "Public/Secret Key" : (AUTH_LABEL[row.original.authMethod] ?? row.original.authMethod) },
    { accessorKey: "lastConnectedAt", header: "Son Bağlantı", enableSorting: false, cell: ({ row }) => <span className="text-muted-foreground">{fmtDate(row.original.lastConnectedAt)}</span> },
    { accessorKey: "status", header: "Durum", enableSorting: false, cell: ({ getValue }) => getValue() ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge> },
    { id: "plugin", header: "Eklenti", enableSorting: false, cell: ({ row }) => <VersionCell c={row.original} v={versions[row.original.id]} part="plugin" busy={updating[row.original.id]} onUpdate={update} /> },
    { id: "theme", header: "Tema", enableSorting: false, cell: ({ row }) => <VersionCell c={row.original} v={versions[row.original.id]} part="theme" busy={updating[row.original.id]} onUpdate={update} /> },
  ], [versions, updating, update]);

  const rowActions = (c: ChannelRow): RowAction[] => [
    { label: "Düzenle", onClick: () => setEditing(c) },
    { label: "Sil", danger: true, onClick: async () => {
      if (!(await confirmDialog({ text: `${c.name} silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
      try { await deleteChannels([c.id]); toast.success("Silindi"); reload(); } catch { toast.error("İşlem başarısız"); }
    } },
  ];

  return (
    <>
      <DataGrid<ChannelRow>
        columns={columns}
        fetcher={fetcher}
        getRowId={(c) => c.id}
        enableSelection
        rowActions={rowActions}
        reloadKey={reloadKey}
        searchPlaceholder="Site ara…"
        toolbarLeft={<Button size="sm" onClick={() => setCreateMode("choose")}><Plus className="size-4" /> Yeni Site</Button>}
        toolbarExtra={() => <Button size="sm" variant="outline" onClick={() => loadVersions(pageIds.current)} title="Sitelerdeki eklenti ve tema sürümlerini yeniden oku"><RefreshCw className="size-4" /> Sürümleri denetle</Button>}
        bulkActions={[{ label: "Seçilenleri sil", run: deleteChannels, confirm: "Seçili siteler silinsin mi?" }]}
      />
      <Modal open={!!createMode} onClose={() => setCreateMode(null)} title={createMode === "existing" ? "Mevcut Mağaza Bağla (WooCommerce)" : createMode === "new" ? "Yeni Mağaza" : createMode === "affiliate" ? "Affiliate Sitesi" : "Site Ekle"} className="max-w-2xl">
        {createMode === "choose" && (
          <div className={`grid gap-3 ${affiliateOn ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
            <button onClick={() => setCreateMode("existing")} className="flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors hover:border-primary/50 hover:bg-accent/40">
              <Store className="size-6 text-primary" />
              <div className="font-semibold">Mevcut Mağaza</div>
              <p className="text-sm text-muted-foreground">Hâlihazırda satışta olan bir WooCommerce sitesini bağlayın. Ürünleri XML havuzuyla eşleştirip <strong>sadece kârlılığı/veriyi</strong> yönetiriz — mükerrer açmadan.</p>
            </button>
            <button onClick={() => setCreateMode("new")} className="flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors hover:border-primary/50 hover:bg-accent/40">
              <PackageSearch className="size-6 text-primary" />
              <div className="font-semibold">Yeni Mağaza</div>
              <p className="text-sm text-muted-foreground">Sıfır ürünle başlayan bir mağaza (WooCommerce veya SmartStore). Ürünleri havuzdan biz yayınlarız.</p>
            </button>
            {affiliateOn && (
              <button onClick={() => setCreateMode("affiliate")} className="flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors hover:border-primary/50 hover:bg-accent/40">
                <Link2 className="size-6 text-primary" />
                <div className="font-semibold">Affiliate Sitesi</div>
                <p className="text-sm text-muted-foreground">Amazon ortaklık inceleme sitesi (WooCommerce). Yalnız <strong>Affiliate Marketing</strong> bölümünde görünür ve oradan yönetilir.</p>
              </button>
            )}
          </div>
        )}
        {createMode === "new" && <ChannelForm onDone={(s) => { setCreateMode(null); afterSave(s); }} />}
        {createMode === "affiliate" && <ChannelForm defaultPurpose="affiliate" onDone={(s) => { setCreateMode(null); afterSave(s); }} />}
        {createMode === "existing" && (
          <ChannelForm lockWoo onDone={() => { setCreateMode(null); reload(); toast.info("Site eklendi. Sitedeki 'Devralma' sekmesinden test (kuru çalışma) çalıştırın."); }}
            hint={
              <>
                <button type="button" onClick={() => setCreateMode("choose")} className="mb-1 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3" /> geri</button>
                <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-xs text-muted-foreground">Mevcut mağaza modu. Bağladıktan sonra <strong>Devralma</strong> sekmesinde önce <strong>test (kuru çalışma)</strong> yapılır; hiçbir veri değişmez.</div>
              </>
            } />
        )}
      </Modal>
      <Modal open={!!editing} onClose={() => setEditing(null)} title="Siteyi Düzenle" className="max-w-2xl">
        {editing && <ChannelForm channel={editing} onDone={(s) => { setEditing(null); afterSave(s); }} />}
      </Modal>
    </>
  );
}

function VersionCell({ c, v, part, busy, onUpdate }: {
  c: ChannelRow; v: SiteVersion | "loading" | undefined; part: "plugin" | "theme"; busy?: "plugin" | "theme"; onUpdate: (c: ChannelRow, part: "plugin" | "theme") => void;
}) {
  if (c.type !== "woocommerce") return <span className="text-muted-foreground">—</span>;
  if (!v || v === "loading") return <Loader2 className="size-4 animate-spin text-muted-foreground" />;
  if (!v.ok) return <span className="text-xs text-destructive" title={v.error}>Okunamadı</span>;
  if (part === "plugin" && !v.plugin) return <span className="text-xs text-muted-foreground" title={v.reason}>{v.reason ?? "—"}</span>;
  const cur = part === "plugin" ? v.plugin : v.theme;
  const latest = part === "plugin" ? v.latestPlugin : v.latestTheme;
  const old = part === "plugin" ? v.pluginOld : v.themeOld;
  const name = part === "plugin" ? "Velocity" : v.themeName ?? v.themeSlug ?? "—";
  if (part === "theme" && !v.latestTheme) {
    return <div className="text-xs"><div>{name}</div><div className="text-muted-foreground">{cur ? `v${cur} · ` : ""}panel yönetmiyor</div></div>;
  }
  return (
    <div className="space-y-1 whitespace-nowrap text-xs">
      <div>{name} <span className="tabular-nums text-muted-foreground">v{cur ?? "?"}</span></div>
      {old ? (
        v.manageable ? (
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={!!busy} onClick={() => onUpdate(c, part)}>
            {busy === part ? <Loader2 className="size-3.5 animate-spin" /> : <DownloadCloud className="size-3.5" />} v{latest}&apos;e güncelle
          </Button>
        ) : <span className="text-amber-700 dark:text-amber-400" title={v.reason}>v{latest} var (App Password gerekir)</span>
      ) : <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-3.5" /> güncel</span>}
    </div>
  );
}
