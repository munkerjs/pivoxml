"use client";
// Ürün detayı > Uyumlu Ürünler: bu ürünün uyumlu ürünlerini buradan ekle / kaldır. "İki yönlü" seçiliyse seçilen ürünlere de
// bu ürün uyumlu olarak atanır (yazıcıya kartuş tanımla → kartuşun sayfasında yazıcı görünür). Onaylı ilişkiler ürünün
// yayında olduğu sitelere hemen yazılır (Pivomart "Uyumlu ürünler" kutusu). Toplu öneri/onay: Ürünler > Uyumlu Ürünler.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Plus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/switch";
import { confirmDialog } from "@/lib/confirm";
import { KIND_META, classify, type CompatKind } from "@/lib/compat/engine";
import { MscPickerModal, type PickedMsc } from "../MscPickerModal";
import { addCardCompat, fetchCardCompat, removeCardCompat } from "./compatActions";

type Row = Awaited<ReturnType<typeof fetchCardCompat>>[number];
type PushRes = { written: number; unchanged: number; failed: number; sites: number; errors: string[] } | undefined;
const KINDS = Object.entries(KIND_META) as [CompatKind, (typeof KIND_META)[CompatKind]][];
const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

function pushNote(p: PushRes) {
  if (!p || !p.sites) return " Ürün henüz bir sitede yayında değil; yayınlanınca Uyumlu Ürünler sayfasından gönderilir.";
  return p.failed ? ` ${p.written} sitede güncellendi, ${p.failed} sitede yazılamadı.` : ` ${p.written} sitede güncellendi.`;
}

/** Bu kart cihaz mı sarf mı: başlıklar buna göre (sarfta "Uyumlu yazıcılar" bu ürünün sayfasındaki başlıktır). */
function defaults(name: string): { kind: CompatKind; supply: boolean } {
  const c = classify({ id: "", name });
  return { kind: c?.kind ?? "printer", supply: c?.role === "supply" };
}
const labelsFor = (kind: CompatKind, supply: boolean) => supply
  ? { label: KIND_META[kind].reverseLabel, reverse: KIND_META[kind].label }
  : { label: KIND_META[kind].label, reverse: KIND_META[kind].reverseLabel };

function AddModal({ mscId, productName, onClose, onDone }: { mscId: string; productName: string; onClose: () => void; onDone: () => void }) {
  const init = defaults(productName);
  const [kind, setKind] = React.useState<CompatKind>(init.kind);
  const [supply, setSupply] = React.useState(init.supply);
  const [label, setLabel] = React.useState(labelsFor(init.kind, init.supply).label);
  const [rev, setRev] = React.useState(labelsFor(init.kind, init.supply).reverse);
  const [targets, setTargets] = React.useState<PickedMsc[]>([]);
  const [twoWay, setTwoWay] = React.useState(true);
  const [pick, setPick] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const reset = (k: CompatKind, s: boolean) => { const l = labelsFor(k, s); setLabel(l.label); setRev(l.reverse); };

  const save = async () => {
    setBusy(true);
    try {
      const r = await addCardCompat(mscId, { kind, label, reverseLabel: rev, targetIds: targets.map((t) => t.id), twoWay });
      if (!r.ok) { toast.error(r.error ?? "Eklenemedi"); return; }
      toast.success(`${targets.length} uyumlu ürün eklendi${twoWay ? " (seçilen ürünlere de bu ürün atandı)" : ""}.${pushNote(r.push)}`);
      onDone(); onClose();
    } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={() => !busy && onClose()} title="Uyumlu ürün ekle" className="max-w-2xl">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Tür</Label>
            <select className={sel} value={kind} onChange={(e) => { const k = e.target.value as CompatKind; setKind(k); reset(k, supply); }}>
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
            <Button size="sm" variant="outline" className="ml-auto" onClick={() => setPick(true)}><Plus className="size-4" /> Ürün seç</Button></div>
          <div className="max-h-56 divide-y overflow-y-auto rounded-md border text-sm">
            {targets.map((t) => (
              <div key={t.id} className="flex items-center gap-2 p-2">
                <span className="min-w-0 flex-1 truncate">{t.name}</span><span className="text-xs text-muted-foreground">{t.sku ?? ""}</span>
                <Button size="icon" variant="ghost" className="size-7" onClick={() => setTargets((x) => x.filter((y) => y.id !== t.id))}><X className="size-4" /></Button>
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
        <div className="flex justify-end gap-2 border-t pt-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
          <Button onClick={save} disabled={busy || !targets.length}>{busy && <Loader2 className="size-4 animate-spin" />} Kaydet ve sitelere gönder</Button>
        </div>
        <MscPickerModal open={pick} onClose={() => setPick(false)} initial={targets} max={60} title="Uyumlu ürünleri seç"
          onApply={(ps) => { setTargets(ps.filter((p) => p.id !== mscId)); setPick(false); }} />
      </div>
    </Modal>
  );
}

export function CompatTab({ mscId, productName }: { mscId: string; productName: string }) {
  const [rows, setRows] = React.useState<Row[] | null>(null);
  const [add, setAdd] = React.useState(false);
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
  const groups = new Map<string, { label: string; role: string; status: string; items: Row[] }>();
  for (const r of rows) {
    const k = `${r.role}|${r.groupId}`;
    const g = groups.get(k) ?? { label: r.label, role: r.role, status: r.status, items: [] };
    g.items.push(r);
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
        <Button size="sm" onClick={() => setAdd(true)}><Plus className="size-4" /> Uyumlu ürün ekle</Button>
      </div>
      {!groups.size && <p className="rounded-md border p-4 text-sm text-muted-foreground">Bu ürün için uyumlu ürün tanımlı değil.</p>}
      {[...groups.values()].map((g, i) => (
        <div key={i} className="rounded-lg border">
          <div className="flex items-center gap-2 border-b px-3 py-2 text-sm font-medium">
            {g.label}
            <Badge variant={g.status === "approved" ? "success" : "outline"}>{g.status === "approved" ? "Onaylı" : "Öneri"}</Badge>
            <span className="ml-auto text-xs text-muted-foreground">{g.role === "anchor" ? "bu ürünle uyumlu" : "bu ürünün atandığı ürünler"}</span>
          </div>
          <ul className="divide-y text-sm">
            {g.items.map((r) => (
              <li key={r.otherId} className="flex items-center gap-2 px-3 py-1.5">
                <Link href={`/msc/${r.otherId}`} className="min-w-0 flex-1 truncate hover:underline">{r.otherName}</Link>
                <span className="text-xs text-muted-foreground">{r.otherSku ?? ""}</span>
                {r.itemStatus === "suggested" && <Badge variant="outline">öneri</Badge>}
                <Button size="icon" variant="ghost" className="size-7" title="Kaldır" disabled={busy === r.otherId + r.groupId} onClick={() => remove(r)}>
                  {busy === r.otherId + r.groupId ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {add && <AddModal mscId={mscId} productName={productName} onClose={() => setAdd(false)} onDone={load} />}
    </div>
  );
}
