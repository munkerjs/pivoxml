"use client";
// Ürünler > Ürün Varyantları. Şimdilik "Renk" (ileride beden vb. aynı sayfaya sekme olarak eklenir):
//  1) Sitelerde renk seçenekleri: Pivomart sitesi başına aç/kapa + görünüm (tema ayarı; tek gerçek kaynak site),
//  2) Elle renk grupları (ürün detayından ya da buradan kurulur; sitede otomatik eşleştirmeyi ezer),
//  3) Eşleştirmeye katılmayan ürünler.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Palette, Plus, RefreshCw, Search, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { confirmDialog } from "@/lib/confirm";
import { swatchHex } from "@/lib/colorVariants/match";
import { MscPickerModal, type PickedMsc } from "../MscPickerModal";
import { ColorGroupEditor, pushSummary, type EditorMember } from "./ColorGroupEditor";
import { guessColor } from "@/lib/colorVariants/match";
import {
  clearCardColor, deleteColorGroup, getColorSiteState, listColorExcluded, listColorGroups, listColorSites, listSeriesSuggestions, saveColorSiteSettings,
  type ColorSiteState, type SeriesSuggestion,
} from "./actions";

const STYLES = [
  { value: "photo", label: "Ürün fotoğrafı (kare)" },
  { value: "photo_round", label: "Ürün fotoğrafı (yuvarlak)" },
  { value: "photo_name", label: "Fotoğraf + renk adı" },
  { value: "dot", label: "Yuvarlak renk kutusu" },
  { value: "name", label: "Yalnız renk adı" },
];
const PAGE = 20;

export function VariantsView() {
  const [tick, setTick] = React.useState(0);
  return (
    <Tabs defaultValue="renk">
      <TabsList>
        <TabsTrigger value="renk"><Palette className="mr-1.5 size-4" /> Renk</TabsTrigger>
      </TabsList>
      <TabsContent value="renk" className="space-y-4 pt-4">
        <HowItWorks />
        <SitesCard />
        <SuggestionsCard onSaved={() => setTick((t) => t + 1)} />
        <GroupsCard tick={tick} />
        <ExcludedCard />
      </TabsContent>
    </Tabs>
  );
}

function HowItWorks() {
  return (
    <Card>
      <CardContent className="space-y-2 py-4 text-sm">
        <p className="font-semibold">Renk seçenekleri nasıl çalışır?</p>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li><b className="text-foreground">Otomatik (varsayılan):</b> Pivomart, sitedeki ürünlerin adlarından aynı ürünün renklerini bulur — aynı marka, ortak kategori ve adı yalnız tek bir renk kelimesiyle ayrılan ürünler (ör. &quot;Kraf … 770 Mavi&quot; / &quot;… 770 Yeşil&quot;). Emin olmadığı ürünü eşleştirmez.</li>
          <li><b className="text-foreground">Elle grup:</b> Ürün detayı &gt; Renk Varyantları ya da aşağıdan kurduğunuz grup sitede AYNEN görünür; o ürünlerde otomatik eşleştirme devreye girmez.</li>
          <li><b className="text-foreground">Önerilen gruplar:</b> Adında renkten önce her renkte değişen bir kod olan ürünler (ör. &quot;… 11s Rose Pink&quot; / &quot;… 03s Lemon&quot;) sitede otomatik eşleşmez; panel bunları aşağıda önerir, siz onaylarsınız.</li>
          <li><b className="text-foreground">Katma:</b> İşaretlediğiniz üründe renk seçenekleri hiç gösterilmez.</li>
        </ul>
        <p className="text-xs text-muted-foreground">Her renk kendi ürün sayfasıdır; kutucuğa tıklayan o rengin sayfasına gider. Tükenmiş renk soluk ve çizgili görünür.</p>
      </CardContent>
    </Card>
  );
}

/* ───────────── Siteler ───────────── */

function SitesCard() {
  const [sites, setSites] = React.useState<{ channelId: string; name: string; storeUrl: string }[] | null>(null);
  React.useEffect(() => { listColorSites().then(setSites).catch(() => setSites([])); }, []);
  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div>
          <h3 className="font-semibold">Sitelerde renk seçenekleri</h3>
          <p className="text-sm text-muted-foreground">Her Pivomart sitesi için aç / kapa ve görünüm. Ayar sitede saklanır (Site &gt; Tasarım &gt; Pivomart &gt; Ürün sayfası ile aynı).</p>
        </div>
        {sites === null ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Siteler alınıyor…</p>
          : !sites.length ? <p className="text-sm text-muted-foreground">WooCommerce sitesi yok.</p>
            : (
              <div className="divide-y rounded-lg border">
                {sites.map((s) => <SiteRow key={s.channelId} site={s} />)}
              </div>
            )}
      </CardContent>
    </Card>
  );
}

function SiteRow({ site }: { site: { channelId: string; name: string; storeUrl: string } }) {
  const [st, setSt] = React.useState<ColorSiteState | null>(null);
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(() => {
    setSt(null);
    getColorSiteState(site.channelId).then(setSt).catch(() => setSt({ channelId: site.channelId, name: "", storeUrl: "", ok: false, error: "Siteye bağlanılamadı.", manageable: false, version: null, supported: false, enabled: false, style: "photo" }));
  }, [site.channelId]);
  React.useEffect(() => { load(); }, [load]);
  const save = async (v: { enabled: boolean; style: string }) => {
    if (!st) return;
    const prev = st;
    setSt({ ...st, ...v }); setBusy(true);
    try {
      const r = await saveColorSiteSettings(site.channelId, v);
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi."); setSt(prev); } else toast.success(`${site.name}: kaydedildi.`);
    } catch { toast.error("Kaydedilemedi."); setSt(prev); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex flex-wrap items-center gap-3 p-3">
      <div className="min-w-[200px] flex-1">
        <div className="font-medium">{site.name}</div>
        <div className="text-xs text-muted-foreground">{site.storeUrl.replace(/^https?:\/\//, "")}</div>
      </div>
      {!st ? <Loader2 className="size-4 animate-spin text-muted-foreground" />
        : !st.ok ? <span className="text-sm text-destructive">{st.error}</span>
          : !st.manageable ? <span className="text-sm text-muted-foreground">Pivomart etkin değil</span>
            : !st.supported ? (
              <span className="text-sm text-amber-700 dark:text-amber-400">
                Pivomart {st.version} renk seçeneklerini desteklemiyor (≥0.2.38).{" "}
                <Link href={`/channels/${site.channelId}?tab=design&sub=pivomart`} className="underline">Temayı güncelle</Link>
              </span>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm">
                  <Switch checked={st.enabled} disabled={busy} onCheckedChange={(on) => void save({ enabled: on, style: st.style })} />
                  {st.enabled ? "Açık" : "Kapalı"}
                </label>
                <select className="h-9 rounded-md border border-input bg-transparent px-2 text-sm" value={st.style} disabled={busy || !st.enabled}
                  onChange={(e) => void save({ enabled: st.enabled, style: e.target.value })} aria-label="Görünüm">
                  {STYLES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                <span className="text-xs text-muted-foreground">Pivomart {st.version}</span>
              </div>
            )}
      <button type="button" onClick={load} className="rounded p-1 text-muted-foreground hover:bg-muted" aria-label="Yenile"><RefreshCw className="size-4" /></button>
    </div>
  );
}

/* ───────────── Elle gruplar ───────────── */

type Group = Awaited<ReturnType<typeof listColorGroups>>["rows"][number];

function GroupsCard({ tick }: { tick: number }) {
  const [data, setData] = React.useState<{ rows: Group[]; total: number } | null>(null);
  const [q, setQ] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(0);
  const [edit, setEdit] = React.useState<{ groupKey: string | null; members: EditorMember[] } | null>(null);
  const [picker, setPicker] = React.useState(false);

  const load = React.useCallback(() => {
    listColorGroups({ search, page, pageSize: PAGE }).then((r) => setData({ rows: r.rows, total: r.total })).catch(() => setData({ rows: [], total: 0 }));
  }, [search, page]);
  React.useEffect(() => { load(); }, [load, tick]);

  const remove = async (g: Group) => {
    if (!(await confirmDialog({ title: "Renk grubunu sil", text: `${g.members.length} ürünlük grup silinsin mi? Ürünler otomatik eşleştirmeye döner.`, confirmText: "Sil", danger: true }))) return;
    try {
      const r = await deleteColorGroup(g.groupKey);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`Grup silindi. ${pushSummary(r.push)}`);
      load();
    } catch { toast.error("Silinemedi."); }
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;

  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-semibold">Elle renk grupları {data ? <span className="text-sm font-normal text-muted-foreground">({data.total.toLocaleString("tr-TR")})</span> : null}</h3>
            <p className="text-sm text-muted-foreground">Bu gruplardaki ürünler sitede tam olarak burada gördüğünüz renklerle gösterilir.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setPage(0); setSearch(q.trim()); }}>
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ürün adı, stok kodu ya da renk…" className="w-64" />
              <Button type="submit" size="sm" variant="outline"><Search className="size-4" /></Button>
            </form>
            <Button size="sm" onClick={() => setPicker(true)}><Plus className="size-4" /> Yeni renk grubu</Button>
          </div>
        </div>

        {data === null ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</p>
          : !data.rows.length ? <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">{search ? "Aramaya uyan grup yok." : "Henüz elle grup yok — ürünler sitede otomatik eşleştiriliyor."}</p>
            : (
              <ul className="divide-y rounded-lg border">
                {data.rows.map((g) => (
                  <li key={g.groupKey} className="flex flex-wrap items-center gap-3 p-3">
                    <div className="min-w-[240px] flex-1 space-y-1.5">
                      <div className="line-clamp-1 text-sm font-medium" title={g.members[0]?.name}>{g.members[0]?.name ?? "—"}</div>
                      <ul className="flex flex-wrap gap-1.5">
                        {g.members.map((m) => (
                          <li key={m.mscId}>
                            <Link href={`/msc/${m.mscId}?tab=renk`} title={m.name} className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs hover:border-primary ${m.deleted ? "line-through opacity-60" : ""}`}>
                              <span className="size-3 rounded-full border" style={{ background: m.hex ?? swatchHex(m.color) ?? "transparent" }} />
                              {m.color}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <span className="text-xs text-muted-foreground">{new Date(g.updatedAt).toLocaleDateString("tr-TR")}</span>
                    <div className="flex gap-1">
                      <Button size="sm" variant="outline" onClick={() => setEdit({ groupKey: g.groupKey, members: g.members.map((m) => ({ mscId: m.mscId, name: m.name, sku: m.sku, image: m.image, stock: m.stock, color: m.color, hex: m.hex })) })}>Düzenle</Button>
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void remove(g)} aria-label="Grubu sil"><Trash2 className="size-4" /></Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
        {data && pages > 1 && (
          <div className="flex items-center justify-end gap-2 text-sm">
            <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Önceki</Button>
            <span className="tabular-nums">{page + 1} / {pages}</span>
            <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Sonraki</Button>
          </div>
        )}
      </CardContent>

      {picker && (
        <MscPickerModal open onClose={() => setPicker(false)} initial={[]} max={30} title="Renk grubu için ürünleri seçin"
          onApply={(picked: PickedMsc[]) => { setPicker(false); setEdit({ groupKey: null, members: picked.map((p) => ({ mscId: p.id, name: p.name, sku: p.sku, image: p.image, color: guessColor(p.name), hex: null })) }); }} />
      )}
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.groupKey ? "Renk grubunu düzenle" : "Yeni renk grubu"} className="max-w-3xl">
          <ColorGroupEditor groupKey={edit.groupKey} initial={edit.members} onCancel={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />
        </Modal>
      )}
    </Card>
  );
}

/* ───────────── Önerilen gruplar (seri kodu + renk adı) ───────────── */

function SuggestionsCard({ onSaved }: { onSaved: () => void }) {
  const [data, setData] = React.useState<{ ok: boolean; error?: string; groups: SeriesSuggestion[] } | null>(null);
  const [hidden, setHidden] = React.useState<Set<string>>(new Set());
  const [edit, setEdit] = React.useState<SeriesSuggestion | null>(null);
  const [more, setMore] = React.useState(false);
  const load = React.useCallback(() => {
    setData(null);
    listSeriesSuggestions().then(setData).catch(() => setData({ ok: false, error: "Öneriler alınamadı.", groups: [] }));
  }, []);
  React.useEffect(() => { load(); }, [load]);
  const groups = (data?.groups ?? []).filter((g) => !hidden.has(g.key));
  const shown = more ? groups : groups.slice(0, 10);
  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-1.5 font-semibold"><Sparkles className="size-4 text-primary" /> Önerilen gruplar {data?.ok ? <span className="text-sm font-normal text-muted-foreground">({groups.length})</span> : null}</h3>
            <p className="text-sm text-muted-foreground">Adı aynı, yalnız seri kodu ve renk adı farklı ürünler (ör. &quot;… Gövde 11s Rose Pink&quot; / &quot;… 03s Lemon&quot;). Sitede otomatik eşleşmezler; inceleyip kaydettiğiniz grup sitelere gider.</p>
          </div>
          <Button size="sm" variant="outline" onClick={load}><RefreshCw className="size-4" /> Yenile</Button>
        </div>
        {data === null ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Ürünler taranıyor…</p>
          : !data.ok ? <p className="text-sm text-destructive">{data.error}</p>
            : !groups.length ? <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Öneri yok.</p>
              : (
                <ul className="divide-y rounded-lg border">
                  {shown.map((g) => (
                    <li key={g.key} className="flex flex-wrap items-center gap-3 p-3">
                      <div className="min-w-[240px] flex-1 space-y-1.5">
                        <div className="text-sm font-medium">{g.title} <span className="font-normal text-muted-foreground">· {g.total} renk{g.total > g.members.length ? ` (bir grupta en çok ${g.members.length}; ilk ${g.members.length} önerildi)` : ""}</span></div>
                        <ul className="flex flex-wrap gap-1.5">
                          {g.members.map((m) => (
                            <li key={m.mscId} title={m.name} className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs">
                              <span className="size-3 rounded-full border" style={{ background: swatchHex(m.color) ?? "transparent" }} />
                              {m.color}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="flex gap-1">
                        <Button size="sm" onClick={() => setEdit(g)}>İncele ve kaydet</Button>
                        <Button size="sm" variant="ghost" onClick={() => setHidden((h) => new Set(h).add(g.key))}>Yoksay</Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
        {groups.length > 10 && <Button size="sm" variant="ghost" onClick={() => setMore((v) => !v)}>{more ? "Daha az göster" : `Tümünü göster (${groups.length})`}</Button>}
      </CardContent>
      {edit && (
        <Modal open onClose={() => setEdit(null)} title="Önerilen renk grubu" className="max-w-3xl">
          <ColorGroupEditor groupKey={null} initial={edit.members.map((m) => ({ mscId: m.mscId, name: m.name, sku: m.sku, image: m.image, stock: m.stock, color: m.color, hex: null }))}
            onCancel={() => setEdit(null)}
            onSaved={() => { const k = edit.key; setEdit(null); setHidden((h) => new Set(h).add(k)); onSaved(); }} />
        </Modal>
      )}
    </Card>
  );
}

/* ───────────── Katılmayanlar ───────────── */

function ExcludedCard() {
  const [rows, setRows] = React.useState<Awaited<ReturnType<typeof listColorExcluded>> | null>(null);
  const load = React.useCallback(() => { listColorExcluded().then(setRows).catch(() => setRows([])); }, []);
  React.useEffect(() => { load(); }, [load]);
  if (!rows || !rows.length) return null;
  const back = async (id: string) => {
    try {
      const r = await clearCardColor(id);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`Otomatik eşleştirmeye döndü. ${pushSummary(r.push)}`);
      load();
    } catch { toast.error("Kaydedilemedi."); }
  };
  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <h3 className="font-semibold">Renk eşleştirmesine katılmayanlar <span className="text-sm font-normal text-muted-foreground">({rows.length})</span></h3>
        <ul className="divide-y rounded-lg border">
          {rows.map((r) => (
            <li key={r.mscId} className="flex items-center gap-3 p-2 text-sm">
              {r.image
                // eslint-disable-next-line @next/next/no-img-element -- kart görseli
                ? <img src={r.image} alt="" className="size-9 rounded border bg-white object-contain" />
                : <div className="size-9 rounded border bg-muted" />}
              <Link href={`/msc/${r.mscId}?tab=renk`} className="flex-1 hover:underline">{r.name}</Link>
              <span className="text-xs text-muted-foreground">{r.sku ?? ""}</span>
              <Button size="sm" variant="outline" onClick={() => void back(r.mscId)}>Otomatiğe döndür</Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
