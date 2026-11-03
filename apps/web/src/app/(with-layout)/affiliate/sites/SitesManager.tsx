"use client";
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, Loader2, Pencil, Plus, Settings2, Store, Trash2 } from "lucide-react";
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

type Stats = Record<string, { published: number; failed: number }>;

export function SitesManager({ sites, stats }: { sites: ChannelRow[]; stats: Stats }) {
  const router = useRouter();
  const [adding, setAdding] = React.useState(false);
  const [editing, setEditing] = React.useState<ChannelRow | null>(null);
  const done = () => { setAdding(false); setEditing(null); router.refresh(); };

  const remove = async (s: ChannelRow) => {
    const n = stats[s.id]?.published ?? 0;
    if (!(await confirmDialog({
      text: `${s.name} PivoXML'den kaldırılsın mı?${n ? ` Sitedeki ${n} ürün sitede KALIR; yalnız PivoXML bağlantısı silinir.` : ""}`,
      danger: true, confirmText: "Evet, kaldır",
    }))) return;
    try { await deleteChannels([s.id]); toast.success("Site kaldırıldı."); router.refresh(); } catch { toast.error("İşlem başarısız."); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setAdding(true)}><Plus className="size-4" /> Site ekle</Button>
        <span className="text-sm text-muted-foreground">{sites.length} affiliate sitesi</span>
      </div>

      {sites.length === 0 ? (
        <Card><CardContent className="space-y-2 py-10 text-center text-sm text-muted-foreground">
          <Store className="mx-auto size-8" />
          <p>Henüz affiliate siteniz yok. WordPress sitenizi “Site ekle” ile bağlayın, ardından Pazarlama &gt; AI Mağaza Kurucu&apos;nun
            Affiliate modunda kurulumu yapın.</p>
        </CardContent></Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {sites.map((s) => <SiteCard key={s.id} site={s} stats={stats[s.id]} onEdit={() => setEditing(s)} onRemove={() => remove(s)} />)}
        </div>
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
    </div>
  );
}

function SiteCard({ site, stats, onEdit, onRemove }: { site: ChannelRow; stats?: { published: number; failed: number }; onEdit: () => void; onRemove: () => void }) {
  const aff = site.settings?.affiliate ?? {};
  const [lang, setLang] = React.useState(aff.lang ?? "");
  const saveLang = async (v: string) => {
    setLang(v);
    const r = await setAffiliateSiteLangAction(site.id, v);
    if (!r.ok) toast.error(r.error); else toast.success("Site dili kaydedildi.");
  };
  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <Link href={`/channels/${site.id}`} className="font-semibold hover:underline">{site.name}</Link>
            {site.storeUrl && (
              <a href={site.storeUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 truncate font-mono text-xs text-muted-foreground hover:text-foreground">
                {site.storeUrl.replace(/^https?:\/\//, "")} <ExternalLink className="size-3 shrink-0" />
              </a>
            )}
          </div>
          {site.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span><strong className="text-foreground tabular-nums">{stats?.published ?? 0}</strong> ürün yayında</span>
          {!!stats?.failed && <span className="text-destructive"><strong className="tabular-nums">{stats.failed}</strong> yayında hata</span>}
          <span>Son bağlantı: {site.lastConnectedAt ? new Date(site.lastConnectedAt).toLocaleString("tr-TR") : "—"}</span>
          {site.authMethod !== "app_password" && <span className="text-amber-600">Mağaza kurulumu için Application Password gerekir</span>}
        </div>

        <label className="flex items-center justify-between gap-2 text-sm">
          <span>İçerik dili</span>
          <select value={lang} onChange={(e) => saveLang(e.target.value)} className="h-8 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="" disabled>Ürünün pazaryeri dili</option>
            {CONTENT_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </label>
        <SiteTags siteId={site.id} tags={aff.tags ?? {}} />

        <div className="flex flex-wrap gap-2 border-t pt-3">
          <Button size="sm" variant="outline" asChild><Link href={`/channels/${site.id}`}><Settings2 className="size-4" /> Site detayı</Link></Button>
          <Button size="sm" variant="outline" asChild><Link href={`/marketing/store-builder?tur=affiliate&channel=${site.id}`}><Store className="size-4" /> Mağaza kurucu</Link></Button>
          <Button size="sm" variant="outline" onClick={onEdit}><Pencil className="size-4" /> Bağlantı</Button>
          <Button size="sm" variant="ghost" className="ml-auto text-destructive" onClick={onRemove}><Trash2 className="size-4" /> Kaldır</Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** Site × pazaryeri takip kimliği: Amazon raporunda bu sitenin kazancı ayrı görünür. */
function SiteTags({ siteId, tags }: { siteId: string; tags: Record<string, string> }) {
  const [text, setText] = React.useState(Object.entries(tags).map(([d, t]) => `${d}=${t}`).join("\n"));
  const [saving, setSaving] = React.useState(false);
  const save = async () => {
    const next: Record<string, string> = {};
    for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) { const [d, t] = line.split("="); next[(d ?? "").trim()] = (t ?? "").trim(); }
    setSaving(true);
    const r = await setAffiliateSiteTagsAction(siteId, next).finally(() => setSaving(false));
    if (!r.ok) toast.error(r.error); else toast.success("Takip kimlikleri kaydedildi. Sitedeki ürünler güncellenince linklere yansır.");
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
