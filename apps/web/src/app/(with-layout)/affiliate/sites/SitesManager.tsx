"use client";
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Download, ExternalLink, Loader2, Pencil, Plus, RefreshCw, Settings2, Store, Tags, Trash2 } from "lucide-react";
import type { ChannelRow } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { CONTENT_LANGS } from "@/lib/affiliate/content";
import { ChannelForm } from "../../channels/ChannelForm";
import { deleteChannels } from "../../channels/actions";
import { setAffiliateSiteLangAction, setAffiliateSiteTagsAction } from "../actions";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { getAffiliateSiteVersionsAction, updateAffiliateSiteAction, type AffiliateSiteVersion } from "./siteActions";

type Stats = Record<string, { published: number; failed: number }>;

export function SitesManager({ sites, stats }: { sites: ChannelRow[]; stats: Stats }) {
  const router = useRouter();
  const [adding, setAdding] = React.useState(false);
  const [editing, setEditing] = React.useState<ChannelRow | null>(null);
  const [tagging, setTagging] = React.useState<ChannelRow | null>(null);
  const [ver, setVer] = React.useState<Record<string, AffiliateSiteVersion>>({});
  const [checking, setChecking] = React.useState(false);
  const [updating, setUpdating] = React.useState<Record<string, boolean>>({});
  const done = () => { setAdding(false); setEditing(null); router.refresh(); };

  const ids = React.useMemo(() => sites.map((s) => s.id), [sites]);
  const check = React.useCallback(async () => {
    if (!ids.length) return;
    setChecking(true);
    try { setVer(await getAffiliateSiteVersionsAction(ids)); } finally { setChecking(false); }
  }, [ids]);
  React.useEffect(() => { void check(); }, [check]);

  const update = async (s: ChannelRow) => {
    setUpdating((u) => ({ ...u, [s.id]: true }));
    const r = await updateAffiliateSiteAction(s.id).finally(() => setUpdating((u) => ({ ...u, [s.id]: false })));
    if (r.version) setVer((v) => ({ ...v, [s.id]: r.version! }));
    if (!r.ok) toast.error(`${s.name}: ${r.error}`);
    else toast.success(`${s.name} güncellendi${r.version?.theme ? ` — PivoAffiliate v${r.version.theme}` : ""}.`);
  };
  const outdated = sites.filter((s) => ver[s.id]?.needsUpdate);
  const updateAll = async () => {
    for (const s of outdated) await update(s); // sırayla: her site kendi /self-update kilidini kullanır
  };

  const remove = async (s: ChannelRow) => {
    const n = stats[s.id]?.published ?? 0;
    if (!(await confirmDialog({
      text: `${s.name} PivoXML'den kaldırılsın mı?${n ? ` Sitedeki ${n} ürün sitede KALIR; yalnız PivoXML bağlantısı silinir.` : ""}`,
      danger: true, confirmText: "Evet, kaldır",
    }))) return;
    try { await deleteChannels([s.id]); toast.success("Site kaldırıldı."); router.refresh(); } catch { toast.error("İşlem başarısız."); }
  };

  const columns: SimpleColumn<ChannelRow>[] = [
    {
      id: "name", header: "Site", sortValue: (s) => s.name.toLocaleLowerCase("tr"), hideable: false,
      cell: (s) => (
        <div className="min-w-0">
          <Link href={`/channels/${s.id}`} className="font-medium hover:underline">{s.name}</Link>
          {s.storeUrl && (
            <a href={s.storeUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 truncate font-mono text-xs text-muted-foreground hover:text-foreground">
              {s.storeUrl.replace(/^https?:\/\//, "")} <ExternalLink className="size-3 shrink-0" />
            </a>
          )}
        </div>
      ),
    },
    { id: "status", header: "Durum", sortValue: (s) => (s.status ? 1 : 0), cell: (s) => (s.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>) },
    {
      id: "theme", header: "Tema", sortValue: (s) => (ver[s.id]?.needsUpdate ? 0 : 1),
      cell: (s) => <ThemeCell v={ver[s.id]} checking={checking} busy={!!updating[s.id]} onUpdate={() => update(s)} />,
    },
    {
      id: "published", header: "Yayında", className: "text-right tabular-nums", headClassName: "text-right", sortValue: (s) => stats[s.id]?.published ?? 0,
      cell: (s) => (
        <span>
          <strong>{stats[s.id]?.published ?? 0}</strong>
          {!!stats[s.id]?.failed && <span className="ml-1 text-xs text-destructive">({stats[s.id]!.failed} hata)</span>}
        </span>
      ),
    },
    { id: "lang", header: "İçerik dili", sortValue: (s) => s.settings?.affiliate?.lang ?? "", cell: (s) => <LangSelect site={s} /> },
    {
      id: "tags", header: "Takip kimlikleri", sortValue: (s) => Object.keys(s.settings?.affiliate?.tags ?? {}).length,
      cell: (s) => {
        const n = Object.keys(s.settings?.affiliate?.tags ?? {}).length;
        return <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setTagging(s)}><Tags className="size-4" /> {n ? `${n} kimlik` : "Ekle"}</Button>;
      },
    },
    {
      id: "auth", header: "Bağlantı", defaultHidden: true, sortValue: (s) => s.authMethod ?? "",
      cell: (s) => (s.authMethod === "app_password" ? <span className="text-xs">Application Password</span> : <span className="text-xs text-amber-600">App Password gerekir</span>),
    },
    {
      id: "last", header: "Son bağlantı", sortValue: (s) => (s.lastConnectedAt ? new Date(s.lastConnectedAt).getTime() : 0),
      cell: (s) => <span className="text-xs text-muted-foreground">{s.lastConnectedAt ? new Date(s.lastConnectedAt).toLocaleString("tr-TR") : "—"}</span>,
    },
    {
      id: "actions", header: "", hideable: false,
      cell: (s) => (
        <div className="flex justify-end gap-1">
          <Button size="icon" variant="ghost" className="size-8" asChild title="Site detayı"><Link href={`/channels/${s.id}`}><Settings2 className="size-4" /></Link></Button>
          <Button size="icon" variant="ghost" className="size-8" asChild title="Mağaza kurucu"><Link href={`/marketing/store-builder?tur=affiliate&channel=${s.id}`}><Store className="size-4" /></Link></Button>
          <Button size="icon" variant="ghost" className="size-8" title="Bağlantıyı düzenle" onClick={() => setEditing(s)}><Pencil className="size-4" /></Button>
          <Button size="icon" variant="ghost" className="size-8 text-destructive" title="Kaldır" onClick={() => remove(s)}><Trash2 className="size-4" /></Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {sites.length === 0 ? (
        <>
          <Button onClick={() => setAdding(true)}><Plus className="size-4" /> Site ekle</Button>
          <Card><CardContent className="space-y-2 py-10 text-center text-sm text-muted-foreground">
            <Store className="mx-auto size-8" />
            <p>Henüz affiliate siteniz yok. WordPress sitenizi “Site ekle” ile bağlayın, ardından Pazarlama &gt; AI Mağaza Kurucu&apos;nun
              Affiliate modunda kurulumu yapın.</p>
          </CardContent></Card>
        </>
      ) : (
        <SimpleGrid
          columns={columns}
          rows={sites}
          getRowId={(s) => s.id}
          searchText={(s) => `${s.name} ${s.storeUrl ?? ""}`}
          searchPlaceholder="Site ara…"
          emptyText="Eşleşen site yok."
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => setAdding(true)}><Plus className="size-4" /> Site ekle</Button>
              {outdated.length > 0 && (
                <Button variant="default" className="bg-amber-600 hover:bg-amber-700" onClick={updateAll} disabled={Object.values(updating).some(Boolean)}>
                  <Download className="size-4" /> Tümünü güncelle ({outdated.length})
                </Button>
              )}
              <Button variant="outline" onClick={() => void check()} disabled={checking}>
                {checking ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Sürümleri denetle
              </Button>
              <span className="text-sm text-muted-foreground">{sites.length} affiliate sitesi · son tema v{ver[sites[0]?.id]?.latestTheme ?? "…"}</span>
            </div>
          }
        />
      )}

      <Modal open={adding} onClose={() => setAdding(false)} title="Affiliate sitesi ekle" className="max-w-2xl">
        {adding && <ChannelForm defaultPurpose="affiliate" onDone={(saved) => {
          if (saved && saved.purpose !== "affiliate") toast.info("Site e-ticaret türünde eklendi; ana Siteler listesinde görünür.");
          done();
        }} />}
      </Modal>
      <Modal open={!!editing} onClose={() => setEditing(null)} title="Siteyi düzenle" className="max-w-2xl">
        {editing && <ChannelForm channel={editing} onDone={(saved) => {
          if (saved && saved.purpose !== "affiliate") toast.info("Site e-ticaret türüne çevrildi; artık ana Siteler listesinde.");
          done();
        }} />}
      </Modal>
      <Modal open={!!tagging} onClose={() => setTagging(null)} title={`Takip kimlikleri — ${tagging?.name ?? ""}`} className="max-w-lg">
        {tagging && <SiteTags siteId={tagging.id} tags={tagging.settings?.affiliate?.tags ?? {}} onSaved={() => { setTagging(null); router.refresh(); }} />}
      </Modal>
    </div>
  );
}

/** Tema sütunu: sitedeki sürüm + güncelleme varsa doğrudan "Güncelle". */
function ThemeCell({ v, checking, busy, onUpdate }: { v?: AffiliateSiteVersion; checking: boolean; busy: boolean; onUpdate: () => void }) {
  if (!v) return checking ? <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" /> Denetleniyor</span> : <span className="text-xs text-muted-foreground">—</span>;
  if (!v.ok) return <span className="text-xs text-destructive" title={v.error}>Bağlanamadı</span>;
  if (!v.theme) return <span className="text-xs text-muted-foreground">Kurulu değil — Mağaza kurucu</span>;
  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-xs">v{v.theme}</span>
      {!v.themeActive && <Badge variant="secondary">pasif</Badge>}
      {v.needsUpdate ? (
        <Button size="sm" className="h-7 bg-amber-600 px-2 hover:bg-amber-700" onClick={onUpdate} disabled={busy} title={`Tema v${v.latestTheme}, eklenti v${v.latestPlugin}`}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />} v{v.latestTheme}&apos;e güncelle
        </Button>
      ) : (
        <span className="inline-flex items-center gap-1 text-xs text-emerald-600"><CheckCircle2 className="size-3.5" /> Güncel</span>
      )}
    </div>
  );
}

function LangSelect({ site }: { site: ChannelRow }) {
  const [lang, setLang] = React.useState(site.settings?.affiliate?.lang ?? "");
  const save = async (v: string) => {
    setLang(v);
    const r = await setAffiliateSiteLangAction(site.id, v);
    if (!r.ok) toast.error(r.error); else toast.success("Site dili kaydedildi.");
  };
  return (
    <select value={lang} onChange={(e) => save(e.target.value)} className="h-8 rounded-md border border-input bg-transparent px-2 text-sm" aria-label="İçerik dili">
      <option value="" disabled>Ürünün pazaryeri dili</option>
      {CONTENT_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
    </select>
  );
}

/** Site × pazaryeri takip kimliği: Amazon raporunda bu sitenin kazancı ayrı görünür. */
function SiteTags({ siteId, tags, onSaved }: { siteId: string; tags: Record<string, string>; onSaved?: () => void }) {
  const [text, setText] = React.useState(Object.entries(tags).map(([d, t]) => `${d}=${t}`).join("\n"));
  const [saving, setSaving] = React.useState(false);
  const save = async () => {
    const next: Record<string, string> = {};
    for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) { const [d, t] = line.split("="); next[(d ?? "").trim()] = (t ?? "").trim(); }
    setSaving(true);
    const r = await setAffiliateSiteTagsAction(siteId, next).finally(() => setSaving(false));
    if (!r.ok) toast.error(r.error); else { toast.success("Takip kimlikleri kaydedildi. Sitedeki ürünler güncellenince linklere yansır."); onSaved?.(); }
  };
  return (
    <div className="space-y-1">
      <div className="text-sm">Takip kimlikleri</div>
      <div className="flex items-start gap-2">
        <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="amazon.com=kahvesitesi-20" aria-label="Takip kimlikleri"
          className="min-h-[52px] w-full rounded-md border border-input bg-transparent px-2 py-1 font-mono text-xs" />
        <Button size="sm" variant="outline" onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : "Kaydet"}</Button>
      </div>
      <p className="text-[11px] text-muted-foreground">Her satıra <span className="font-mono">amazon.com=kimlik-20</span>. Boşsa ülke ya da genel kimlik kullanılır.</p>
    </div>
  );
}
