"use client";
// Ürün detayı > Uyumlu Ürünler: bu ürünün uyumlu ürünlerini buradan ekle / kaldır. "İki yönlü" seçiliyse seçilen ürünlere de
// bu ürün uyumlu olarak atanır (yazıcıya kartuş tanımla → kartuşun sayfasında yazıcı görünür). "Başka ürünlere de ekle" =
// bu üründeki listeyi başka kartlara kopyala. Sekme kartın <form>'u İÇİNDE: her düğme type="button" OLMALI (yoksa tıklama
// kartı kaydedip sitelere senkron başlatır). Toplu öneri/onay: Ürünler > Uyumlu Ürünler.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Copy, Loader2, Plus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/switch";
import { confirmDialog } from "@/lib/confirm";
import { KIND_META, classify, type CompatKind } from "@/lib/compat/engine";
import { MscPickerModal, type PickedMsc } from "../MscPickerModal";
import { addCardCompat, copyCardCompat, fetchCardCompat, removeCardCompat } from "./compatActions";

export type Row = Awaited<ReturnType<typeof fetchCardCompat>>[number];
type PushRes = { written: number; unchanged: number; failed: number; sites: number; errors: string[] } | undefined;
const KINDS = Object.entries(KIND_META) as [CompatKind, (typeof KIND_META)[CompatKind]][];
const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

function pushNote(p: PushRes, sent = true) {
  if (!sent) return " Sitelere gönderilmedi; Ürünler > Uyumlu Ürünler > \"Sitelere gönder\" ile gönderebilirsiniz.";
  if (!p || !p.sites) return " Ürün henüz bir sitede yayında değil; yayınlanınca Uyumlu Ürünler sayfasından gönderilir.";
  return p.failed ? ` ${p.written} sitede güncellendi, ${p.failed} sitede yazılamadı.` : ` ${p.written} sitede güncellendi.`;
}

/** Bu kart cihaz mı sarf mı: başlıklar buna göre (sarfta "Uyumlu yazıcılar" bu ürünün sayfasındaki başlıktır). */
function defaults(name: string): { kind: CompatKind; supply: boolean } {
  const c = classify({ id: "", name });
  return { kind: c?.kind ?? "printer", supply: c?.role === "supply" };
}
// Yapay zeka türleri ("ai-…") KIND_META'da yok: başlıklar gruptan (fallback), tür seçicide kendi adıyla görünür.
const metaOf = (kind: string) => KIND_META[kind as CompatKind] ?? { label: "Uyumlu ürünler", reverseLabel: "Uyumlu cihazlar" };
const labelsFor = (kind: string, supply: boolean) => supply
  ? { label: metaOf(kind).reverseLabel, reverse: metaOf(kind).label }
  : { label: metaOf(kind).label, reverse: metaOf(kind).reverseLabel };

function PushSwitch({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
      <Switch checked={value} onCheckedChange={onChange} />
      <span><b>Kaydedince sitelere de gönder</b><br />
        <span className="text-muted-foreground">Kapalıysa yalnız PivoXML&apos;e kaydedilir; sonra Ürünler &gt; Uyumlu Ürünler &gt; &quot;Sitelere gönder&quot; ile toplu gönderilir.</span></span>
    </label>
  );
}

function AddModal({ mscId, productName, initialKind, initialLabel, onClose, onDone }: { mscId: string; productName: string; initialKind?: string; initialLabel?: string; onClose: () => void; onDone: () => void }) {
  const auto = defaults(productName);
  const aiKind = !!initialKind && !(initialKind in KIND_META);
  const init = { kind: initialKind ?? auto.kind, supply: aiKind ? false : auto.supply };
  const [kind, setKind] = React.useState<string>(init.kind);
  const [supply, setSupply] = React.useState(init.supply);
  const [label, setLabel] = React.useState(aiKind && initialLabel ? initialLabel : labelsFor(init.kind, init.supply).label);
  const [rev, setRev] = React.useState(labelsFor(init.kind, init.supply).reverse);
  const [targets, setTargets] = React.useState<PickedMsc[]>([]);
  const [twoWay, setTwoWay] = React.useState(true);
  const [push, setPush] = React.useState(true);
  const [pick, setPick] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const reset = (k: string, s: boolean) => { const l = labelsFor(k, s); setLabel(l.label); setRev(l.reverse); };

  const save = async () => {
    setBusy(true);
    try {
      const r = await addCardCompat(mscId, { kind, label, reverseLabel: rev, targetIds: targets.map((t) => t.id), twoWay, push });
      if (!r.ok) { toast.error(r.error ?? "Eklenemedi"); return; }
      toast.success(`${targets.length} uyumlu ürün eklendi${twoWay ? " (seçilen ürünlere de bu ürün atandı)" : ""}.${pushNote(r.push, push)}`);
      onDone(); onClose();
    } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={() => !busy && onClose()} title="Uyumlu ürün ekle" className="max-w-2xl">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Tür</Label>
            <select className={sel} value={kind} onChange={(e) => { const k = e.target.value; setKind(k); reset(k, supply); }}>
              {aiKind && <option value={initialKind}>{initialLabel ?? initialKind} (yapay zeka)</option>}
              {KINDS.map(([k, m]) => <option key={k} value={k}>{m.title}</option>)}
            </select>
          </div>
          <div className="space-y-1.5"><Label>Bu ürün</Label>
            <select className={sel} value={supply ? "supply" : "device"} onChange={(e) => { const s = e.target.value === "supply"; setSupply(s); reset(kind, s); }}>
              <option value="device">Cihaz (yazıcı, makine, kalem…)</option>
              <option value="supply">Sarf (kartuş, etiket, film, mürekkep…)</option>
            </select>
          </div>
          <div className="space-y-1.5"><Label>Bu ürünün sayfasındaki başlık</Label><Input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Seçilen ürünlerin sayfasındaki başlık</Label><Input value={rev} maxLength={80} onChange={(e) => setRev(e.target.value)} /></div>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center gap-2"><Label>Uyumlu ürünler ({targets.length})</Label>
            <Button type="button" size="sm" variant="outline" className="ml-auto" onClick={() => setPick(true)}><Plus className="size-4" /> Ürün seç</Button></div>
          <div className="max-h-56 divide-y overflow-y-auto rounded-md border text-sm">
            {targets.map((t) => (
              <div key={t.id} className="flex items-center gap-2 p-2">
                <span className="min-w-0 flex-1 truncate">{t.name}</span><span className="text-xs text-muted-foreground">{t.sku ?? ""}</span>
                <Button type="button" size="icon" variant="ghost" className="size-7" onClick={() => setTargets((x) => x.filter((y) => y.id !== t.id))}><X className="size-4" /></Button>
              </div>
            ))}
            {!targets.length && <p className="p-3 text-muted-foreground">Henüz ürün seçilmedi.</p>}
          </div>
        </div>
        <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
          <Switch checked={twoWay} onCheckedChange={setTwoWay} />
          <span><b>Seçtiğim ürünlere de bu ürünü uyumlu olarak ata</b><br />
            <span className="text-muted-foreground">Ör. yazıcıya kartuşlarını eklerseniz her kartuşun Uyumlu Ürünler&apos;inde bu yazıcı da görünür ve oradan da yönetilebilir.</span></span>
        </label>
        <PushSwitch value={push} onChange={setPush} />
        <div className="flex justify-end gap-2 border-t pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
          <Button type="button" onClick={save} disabled={busy || !targets.length}>{busy && <Loader2 className="size-4 animate-spin" />} {push ? "Kaydet ve sitelere gönder" : "Kaydet"}</Button>
        </div>
        <MscPickerModal open={pick} onClose={() => setPick(false)} initial={targets} max={60} title="Uyumlu ürünleri seç"
          onApply={(ps) => { setTargets(ps.filter((p) => p.id !== mscId)); setPick(false); }} />
      </div>
    </Modal>
  );
}

export type CompatCopyGroup = { key: string; kind: CompatKind; label: string; role: "anchor" | "target"; status: string; items: Row[] };

/** "Bu ürüne eklediklerimi şu ürünlere de ekle": gruptaki seçili ürünler, seçilen hedef kartlara kopyalanır. */
export function CompatCopyModal({ mscId, productName, group, onClose, onDone }: { mscId: string; productName: string; group: CompatCopyGroup; onClose: () => void; onDone: () => void }) {
  const [items, setItems] = React.useState<Set<string>>(new Set(group.items.map((r) => r.otherId)));
  const [dests, setDests] = React.useState<PickedMsc[]>([]);
  const [twoWay, setTwoWay] = React.useState(true);
  const [push, setPush] = React.useState(true);
  const [pick, setPick] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const anchor = group.role === "anchor";
  const toggle = (id: string, on: boolean) => setItems((p) => { const n = new Set(p); if (on) n.add(id); else n.delete(id); return n; });

  const save = async () => {
    setBusy(true);
    try {
      const r = await copyCardCompat(mscId, { role: group.role, kind: group.kind, otherIds: [...items], destIds: dests.map((d) => d.id), twoWay, push });
      if (!r.ok) { toast.error(r.error ?? "Kopyalanamadı"); return; }
      toast.success(`${r.dests} ürüne ${r.links} uyumlu ürün bağlantısı eklendi${twoWay ? " (iki yönlü)" : ""}.${pushNote(r.push, push)}`);
      onDone(); onClose();
    } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={() => !busy && onClose()} title="Başka ürünlere de ekle" className="max-w-3xl">
      <div className="space-y-4 text-sm">
        <p className="text-muted-foreground">{anchor
          ? <>&quot;{productName}&quot; ürününün <b>{group.label}</b> listesindeki seçili ürünler, aşağıda seçeceğiniz ürünlere de uyumlu olarak eklenir.</>
          : <>&quot;{productName}&quot; hangi ürünlerle uyumluysa (<b>{group.label}</b>), seçeceğiniz ürünler de o ürünlere uyumlu olarak eklenir.</>}
          {" "}Hedef üründe zaten olanlar tekrarlanmaz; mevcut başlıklar korunur.</p>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2"><Label>Kopyalanacaklar ({items.size}/{group.items.length})</Label>
              <button type="button" className="ml-auto text-xs text-primary hover:underline" onClick={() => setItems(new Set(group.items.map((r) => r.otherId)))}>Tümü</button>
              <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={() => setItems(new Set())}>Hiçbiri</button></div>
            <div className="max-h-64 divide-y overflow-y-auto rounded-md border">
              {group.items.map((r) => (
                <label key={r.otherId} className="flex cursor-pointer items-center gap-2 p-2 hover:bg-muted/50">
                  <input type="checkbox" checked={items.has(r.otherId)} onChange={(e) => toggle(r.otherId, e.target.checked)} />
                  <span className="min-w-0 flex-1 truncate">{r.otherName}</span><span className="text-xs text-muted-foreground">{r.otherSku ?? ""}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center gap-2"><Label>Eklenecek ürünler ({dests.length})</Label>
              <Button type="button" size="sm" variant="outline" className="ml-auto" onClick={() => setPick(true)}><Plus className="size-4" /> Ürün seç</Button></div>
            <div className="max-h-64 divide-y overflow-y-auto rounded-md border">
              {dests.map((t) => (
                <div key={t.id} className="flex items-center gap-2 p-2">
                  <span className="min-w-0 flex-1 truncate">{t.name}</span><span className="text-xs text-muted-foreground">{t.sku ?? ""}</span>
                  <Button type="button" size="icon" variant="ghost" className="size-7" onClick={() => setDests((x) => x.filter((y) => y.id !== t.id))}><X className="size-4" /></Button>
                </div>
              ))}
              {!dests.length && <p className="p-3 text-muted-foreground">{anchor ? "Ör. aynı filmleri kullanan diğer laminasyon makineleri." : "Ör. aynı makinelere uyan diğer filmler."}</p>}
            </div>
          </div>
        </div>
        <label className="flex items-start gap-3 rounded-lg border p-3">
          <Switch checked={twoWay} onCheckedChange={setTwoWay} />
          <span><b>İki yönlü</b><br /><span className="text-muted-foreground">{anchor
            ? "Kopyalanan her ürünün Uyumlu Ürünler'inde, eklendiği ürün de görünür."
            : "Eklenen ürünlerin Uyumlu Ürünler'inde de bu cihazlar görünür."}</span></span>
        </label>
        <PushSwitch value={push} onChange={setPush} />
        <div className="flex justify-end gap-2 border-t pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
          <Button type="button" onClick={save} disabled={busy || !items.size || !dests.length}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Copy className="size-4" />} {dests.length} ürüne ekle</Button>
        </div>
        <MscPickerModal open={pick} onClose={() => setPick(false)} initial={dests} max={100} title="Eklenecek ürünleri seç"
          onApply={(ps) => { setDests(ps.filter((p) => p.id !== mscId)); setPick(false); }} />
      </div>
    </Modal>
  );
}

export function CompatTab({ mscId, productName }: { mscId: string; productName: string }) {
  const [rows, setRows] = React.useState<Row[] | null>(null);
  const [add, setAdd] = React.useState<{ kind?: string; label?: string } | null>(null);
  const [copy, setCopy] = React.useState<CompatCopyGroup | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  // Kaldırırken karşı üründeki eşlenik de kaldırılsın (yazıcıdan kartuş çıkınca kartuştan da yazıcı çıkar).
  const [twoWay, setTwoWay] = React.useState(true);
  const load = React.useCallback(() => { fetchCardCompat(mscId).then(setRows).catch(() => setRows([])); }, [mscId]);
  React.useEffect(() => { load(); }, [load]);

  const remove = async (r: Row) => {
    if (!(await confirmDialog({
      title: "Uyumlu ürün ilişkisi kaldırılsın mı?",
      text: `"${r.otherName}" bu ürünün uyumlu ürünlerinden çıkarılır${twoWay ? "; karşı ürünün uyumlu ürünlerinden de bu ürün çıkarılır" : ""}. Değişiklik sitelere hemen yazılır.`,
      confirmText: "Kaldır", danger: true,
    }))) return;
    setBusy(r.otherId + r.groupId);
    try {
      const res = await removeCardCompat(mscId, { groupId: r.groupId, role: r.role as "anchor" | "target", kind: r.kind, otherId: r.otherId, twoWay });
      if (!res.ok) { toast.error(res.error ?? "Kaldırılamadı"); return; }
      toast.success(`İlişki kaldırıldı.${pushNote(res.push)}`);
      load();
    } finally { setBusy(null); }
  };

  if (!rows) return <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>;
  // Bu ürünün grupları grup başına; atandığı ürünler tür+başlık başına toplanır (ör. filmin uyduğu TÜM makineler tek kutuda).
  const groups = new Map<string, CompatCopyGroup>();
  for (const r of rows) {
    const k = r.role === "anchor" ? `anchor|${r.groupId}` : `target|${r.kind}|${r.label}`;
    const g: CompatCopyGroup = groups.get(k) ?? { key: k, kind: r.kind as CompatKind, label: r.label, role: r.role as "anchor" | "target", status: r.status, items: [] };
    if (!g.items.some((x) => x.otherId === r.otherId)) g.items.push(r);
    groups.set(k, g);
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">Uyumlu ürünler ürünün sitedeki sayfasında &quot;Uyumlu ürünler&quot; kutusu olarak görünür (Pivomart teması). Otomatik öneriler için
          {" "}<Link href="/msc/compatibility" className="underline">Ürünler &gt; Uyumlu Ürünler</Link>.</p>
        <label className="flex items-center gap-2 text-xs" title="Kaldırırken karşı ürünün uyumlu ürünlerinden de bu ürün çıkarılır">
          <Switch checked={twoWay} onCheckedChange={setTwoWay} /> Kaldırmada iki yönlü
        </label>
        <Button type="button" size="sm" onClick={() => setAdd({})}><Plus className="size-4" /> Uyumlu ürün ekle</Button>
      </div>
      {!groups.size && <p className="rounded-md border p-4 text-sm text-muted-foreground">Bu ürün için uyumlu ürün tanımlı değil.</p>}
      {[...groups.values()].map((g) => (
        <div key={g.key} className="rounded-lg border">
          <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2 text-sm font-medium">
            {g.label}
            <Badge variant={g.status === "approved" ? "success" : "outline"}>{g.status === "approved" ? "Onaylı" : "Öneri"}</Badge>
            <span className="text-xs font-normal text-muted-foreground">{g.role === "anchor" ? `bu ürünle uyumlu · ${g.items.length}` : `bu ürünün atandığı ürünler · ${g.items.length}`}</span>
            <div className="ml-auto flex gap-1">
              {g.role === "anchor" && <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => setAdd({ kind: g.kind, label: g.label })}><Plus className="size-3.5" /> Ürün ekle</Button>}
              <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => setCopy(g)} title="Bu listedeki ürünleri başka ürünlere de ekle"><Copy className="size-3.5" /> Başka ürünlere de ekle</Button>
            </div>
          </div>
          <ul className="divide-y text-sm">
            {g.items.map((r) => (
              <li key={r.otherId} className="flex items-center gap-2 px-3 py-1.5">
                <Link href={`/msc/${r.otherId}`} className="min-w-0 flex-1 truncate hover:underline">{r.otherName}</Link>
                <span className="text-xs text-muted-foreground">{r.otherSku ?? ""}</span>
                {r.itemStatus === "suggested" && <Badge variant="outline">öneri</Badge>}
                <Button type="button" size="icon" variant="ghost" className="size-7" title="Kaldır" disabled={busy === r.otherId + r.groupId} onClick={() => remove(r)}>
                  {busy === r.otherId + r.groupId ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {add && <AddModal mscId={mscId} productName={productName} initialKind={add.kind} initialLabel={add.label} onClose={() => setAdd(null)} onDone={load} />}
      {copy && <CompatCopyModal mscId={mscId} productName={productName} group={copy} onClose={() => setCopy(null)} onDone={load} />}
    </div>
  );
}
