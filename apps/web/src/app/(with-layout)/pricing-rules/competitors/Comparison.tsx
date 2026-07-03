"use client";
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Search, ExternalLink, RefreshCw, TrendingDown, TrendingUp, Minus, Gavel, ArrowDown, ArrowUp, PackageX, Plus, Trash2, Pencil } from "lucide-react";
import type { MscSkuHit } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { getCompetitorComparison, createProductRule, getTargets, searchProducts, addTrackingLink, removeTrackingLink, editTrackingLink, getTrackingUsage, type CompareRow } from "./actions";

const selCls = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm";

const fmt = (x: number | null) => (x == null ? "—" : x.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₺");

export function Comparison() {
  const [rows, setRows] = React.useState<CompareRow[] | null>(null);
  const [q, setQ] = React.useState("");
  const [filter, setFilter] = React.useState<"all" | "expensive" | "cheaper">("all");
  const [ruleFor, setRuleFor] = React.useState<CompareRow | null>(null);
  const [editRow, setEditRow] = React.useState<CompareRow | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [usage, setUsage] = React.useState<{ count: number; limit: number | null } | null>(null);
  const load = React.useCallback(async () => { setRows(null); const [r, u] = await Promise.all([getCompetitorComparison(), getTrackingUsage()]); setRows(r); setUsage(u); }, []);
  React.useEffect(() => { load(); }, [load]);

  const filtered = React.useMemo(() => {
    if (!rows) return [];
    const s = q.trim().toLocaleLowerCase("tr");
    return rows.filter((r) => (filter === "all" || r.status === filter) && (!s || [r.productName, r.sku, r.targetName].some((v) => (v ?? "").toLocaleLowerCase("tr").includes(s))));
  }, [rows, q, filter]);

  if (rows === null) return <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  const nExp = rows.filter((r) => r.status === "expensive").length;
  const nChp = rows.filter((r) => r.status === "cheaper").length;

  if (rows.length === 0) return (
    <div className="space-y-3">
      <div className="flex justify-end"><Button size="sm" onClick={() => setAdding(true)}><Plus className="size-4" /> Rakip Link Ekle</Button></div>
      <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">Takip edilen ürün yok. &quot;Rakip Link Ekle&quot; ile ya da ürün detayındaki &quot;Rakip Fiyatları&quot; sekmesinden ekleyin.</p>
      <Modal open={adding} onClose={() => setAdding(false)} title="Rakip Link Ekle" className="max-w-lg"><AddLinkForm onDone={() => { setAdding(false); load(); }} /></Modal>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative max-w-xs flex-1">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ürün, SKU, rakip ara…" className="pl-8" />
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant={filter === "all" ? "default" : "outline"} onClick={() => setFilter("all")}>Tümü ({rows.length})</Button>
          <Button size="sm" variant={filter === "expensive" ? "default" : "outline"} onClick={() => setFilter("expensive")} className={filter === "expensive" ? "" : "text-red-600"}>Pahalıyız ({nExp})</Button>
          <Button size="sm" variant={filter === "cheaper" ? "default" : "outline"} onClick={() => setFilter("cheaper")} className={filter === "cheaper" ? "" : "text-emerald-600"}>Ucuzuz ({nChp})</Button>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <UsageBadge usage={usage} />
          <Button size="sm" variant="ghost" onClick={load}><RefreshCw className="size-4" /> Yenile</Button>
          <Button size="sm" onClick={() => setAdding(true)}><Plus className="size-4" /> Rakip Link Ekle</Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Ürün</th><th className="px-3 py-2 font-medium">Rakip</th>
              <th className="px-3 py-2 text-right font-medium">Bizim (KDV dahil)</th><th className="px-3 py-2 text-right font-medium">Rakip (KDV dahil)</th>
              <th className="px-3 py-2 text-right font-medium">Fark</th><th className="px-3 py-2 font-medium">Durum</th><th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {filtered.map((r) => (
              <tr key={r.linkId} className="hover:bg-muted/20">
                <td className="px-3 py-2">{r.mscId ? <Link href={`/msc/${r.mscId}`} className="font-medium hover:underline">{r.productName}</Link> : <span className="font-medium">{r.productName} <Badge variant="outline" className="ml-1">Takip</Badge></span>}{r.sku && <span className="ml-1 font-mono text-xs text-muted-foreground">· {r.sku}</span>}</td>
                <td className="px-3 py-2 text-muted-foreground">{r.targetName}</td>
                <td className="px-3 py-2 text-right tabular-nums">{fmt(r.ourPrice)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.lastError && r.compPrice == null ? <span title={r.lastError} className="text-amber-600">okunamadı</span> : fmt(r.compPrice)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.diff == null ? "—" : <span className={r.status === "expensive" ? "text-red-600" : r.status === "cheaper" ? "text-emerald-600" : ""}>{r.diff > 0 ? "+" : ""}{fmt(r.diff)}{r.diffPct != null && <span className="text-xs"> ({r.diffPct > 0 ? "+" : ""}{r.diffPct.toFixed(1)}%)</span>}</span>}</td>
                <td className="px-3 py-2">
                  {r.status === "expensive" ? <Badge variant="destructive"><TrendingUp className="mr-1 size-3" />Pahalıyız</Badge>
                    : r.status === "cheaper" ? <Badge variant="success"><TrendingDown className="mr-1 size-3" />Ucuzuz</Badge>
                    : r.status === "equal" ? <Badge variant="secondary"><Minus className="mr-1 size-3" />Eşit</Badge>
                    : r.status === "external" ? <Badge variant="secondary">Sadece takip</Badge>
                    : <Badge variant="outline">Veri yok</Badge>}
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center justify-end gap-1">
                    {r.mscId && <Button size="sm" variant="outline" className="h-7" onClick={() => setRuleFor(r)}><Gavel className="size-3.5" /> Kural</Button>}
                    <button type="button" title="Düzenle" onClick={() => setEditRow(r)} className="p-1"><Pencil className="size-4 text-muted-foreground hover:text-foreground" /></button>
                    <a href={r.url} target="_blank" rel="noopener noreferrer" title="Rakip sayfası" className="p-1"><ExternalLink className="size-4 text-muted-foreground hover:text-foreground" /></a>
                    <button type="button" title="Rakip linki sil" onClick={async () => { if (await removeTrackingLink(r.linkId).then((x) => x.ok)) { toast.success("Silindi"); load(); } }} className="p-1"><Trash2 className="size-4 text-muted-foreground hover:text-destructive" /></button>
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">Eşleşen kayıt yok.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Fiyatlar <strong>KDV dahil</strong> gösterilir. Rakip fiyatı son çekimden gelir; güncel için Rakip Siteler&apos;den çekim yapın. (Repricing motoru arka planda KDV hariç baz kullanır.)</p>

      <Modal open={ruleFor !== null} onClose={() => setRuleFor(null)} title="Kural Oluştur" className="max-w-md">
        {ruleFor && <QuickRule row={ruleFor} onDone={() => setRuleFor(null)} />}
      </Modal>
      <Modal open={adding} onClose={() => setAdding(false)} title="Rakip Link Ekle" className="max-w-lg">
        <AddLinkForm onDone={() => { setAdding(false); load(); }} />
      </Modal>
      <Modal open={editRow !== null} onClose={() => setEditRow(null)} title="Takip Kaydını Düzenle" className="max-w-lg">
        {editRow && <EditLinkForm row={editRow} onDone={() => { setEditRow(null); load(); }} />}
      </Modal>
    </div>
  );
}

/** Takip kaydını revize et: URL her zaman; MSC'siz kayıtta takip adı da. */
function EditLinkForm({ row, onDone }: { row: CompareRow; onDone: () => void }) {
  const isExternal = !row.mscId;
  const [url, setUrl] = React.useState(row.url);
  const [title, setTitle] = React.useState(isExternal ? row.productName : "");
  const [saving, setSaving] = React.useState(false);
  const save = async () => {
    if (!url.trim()) { toast.error("URL gerekli."); return; }
    if (isExternal && !title.trim()) { toast.error("Takip adı gerekli."); return; }
    setSaving(true);
    const r = await editTrackingLink(row.linkId, url, isExternal ? title : undefined);
    setSaving(false);
    if (r.ok) { toast.success("Güncellendi"); onDone(); } else toast.error(r.error ?? "Güncellenemedi");
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground"><strong>{row.productName}</strong> — rakip: {row.targetName}</p>
      {isExternal && <div className="space-y-1.5"><Label>Takip Adı</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} /></div>}
      <div className="space-y-1.5"><Label>Rakip Ürün URL&apos;si</Label><Input value={url} onChange={(e) => setUrl(e.target.value)} /></div>
      <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" size="sm" onClick={onDone}>Vazgeç</Button><Button size="sm" onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button></div>
    </div>
  );
}

function UsageBadge({ usage }: { usage: { count: number; limit: number | null } | null }) {
  if (!usage) return null;
  const { count, limit } = usage;
  if (limit == null) return <span className="text-xs text-muted-foreground">Takip: {count} ürün</span>;
  const remaining = Math.max(0, limit - count);
  const full = count >= limit;
  return <span className={`rounded-md border px-2 py-1 text-xs ${full ? "border-red-500/40 bg-red-500/10 text-red-600" : "text-muted-foreground"}`}>Takip: {count}/{limit} · kalan {remaining}</span>;
}

/** Takip ekranından: (opsiyonel) ürün ara + rakip site seç + URL → link ekle. Ürün bize ait değilse takip adı girilir. */
function AddLinkForm({ onDone }: { onDone: () => void }) {
  const [q, setQ] = React.useState("");
  const [hits, setHits] = React.useState<MscSkuHit[]>([]);
  const [picked, setPicked] = React.useState<MscSkuHit | null>(null);
  const [notOurs, setNotOurs] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [targets, setTargets] = React.useState<{ id: string; name: string }[]>([]);
  const [targetId, setTargetId] = React.useState("");
  const [url, setUrl] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => { getTargets().then((ts) => setTargets(ts.map((t) => ({ id: t.id, name: t.name })))); }, []);
  React.useEffect(() => {
    if (notOurs || picked || q.trim().length < 2) { setHits([]); return; }
    const id = setTimeout(() => { searchProducts(q).then(setHits); }, 250);
    return () => clearTimeout(id);
  }, [q, picked, notOurs]);

  const save = async () => {
    if (!notOurs && !picked) { toast.error("Ürün seçin veya 'bize ait değil'i işaretleyin."); return; }
    if (notOurs && !title.trim()) { toast.error("Takip adı girin."); return; }
    if (!targetId) { toast.error("Rakip site seçin."); return; }
    if (!url.trim()) { toast.error("Rakip ürün URL'si gerekli."); return; }
    setSaving(true);
    const r = await addTrackingLink(notOurs ? null : picked!.id, notOurs ? title.trim() : null, targetId, url);
    setSaving(false);
    if (r.ok) { toast.success("Rakip link eklendi"); onDone(); } else toast.error(r.error ?? "Eklenemedi");
  };

  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 rounded-lg border bg-muted/20 p-2.5 text-sm">
        <input type="checkbox" checked={notOurs} onChange={(e) => { setNotOurs(e.target.checked); setPicked(null); }} className="size-4" />
        <span>Bu ürün <strong>bize ait değil</strong> — sadece rakip fiyatını takip et (karşılaştırma yapılmaz).</span>
      </label>

      {notOurs ? (
        <div className="space-y-1.5"><Label>Takip Adı</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ör. Rakip XYZ kalem seti" autoFocus /></div>
      ) : (
      <div className="space-y-1.5">
        <Label>Ürün (isim veya SKU ara)</Label>
        {picked ? (
          <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-sm">
            <span><strong>{picked.name}</strong>{picked.sku && <span className="ml-1 font-mono text-xs text-muted-foreground">· {picked.sku}</span>}</span>
            <button type="button" onClick={() => { setPicked(null); setQ(""); }} className="text-xs text-primary hover:underline">değiştir</button>
          </div>
        ) : (
          <>
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="En az 2 karakter…" autoFocus />
            {hits.length > 0 && (
              <div className="max-h-48 overflow-y-auto rounded-md border">
                {hits.map((h) => (
                  <button type="button" key={h.id} onClick={() => { setPicked(h); setHits([]); }} className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-sm hover:bg-accent">
                    <span className="truncate">{h.name}</span><span className="shrink-0 font-mono text-xs text-muted-foreground">{h.sku}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      )}
      <div className="space-y-1.5">
        <Label>Rakip Site</Label>
        <select className={selCls} value={targetId} onChange={(e) => setTargetId(e.target.value)}>
          <option value="">— Seçin —</option>
          {targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        {targets.length === 0 && <p className="text-xs text-muted-foreground">Önce &quot;Rakip Siteler&quot; sekmesinden bir site tanımlayın.</p>}
      </div>
      <div className="space-y-1.5"><Label>Rakip Ürün URL&apos;si</Label><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://rakip.com/urun/..." /></div>
      <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" size="sm" onClick={onDone}>Vazgeç</Button><Button size="sm" onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Ekle</Button></div>
    </div>
  );
}

function QuickRule({ row, onDone }: { row: CompareRow; onDone: () => void }) {
  const [kind, setKind] = React.useState<"below" | "above" | "close">("below");
  const [percent, setPercent] = React.useState("1");
  const [saving, setSaving] = React.useState(false);
  const save = async () => {
    if (!row.mscId) return;
    setSaving(true);
    const r = await createProductRule(row.mscId, row.productName, kind, parseFloat(percent) || 0);
    setSaving(false);
    if (r.ok) { toast.success("Kural oluşturuldu (Repricing Kuralları sekmesinde)"); onDone(); } else toast.error(r.error ?? "Oluşturulamadı");
  };
  const Opt = ({ v, icon: Icon, title, desc }: { v: typeof kind; icon: React.ElementType; title: string; desc: string }) => (
    <label className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 ${kind === v ? "border-primary bg-primary/5" : ""}`}>
      <input type="radio" name="qr" checked={kind === v} onChange={() => setKind(v)} className="mt-0.5" />
      <span className="min-w-0"><span className="flex items-center gap-1.5 text-sm font-medium"><Icon className="size-4" /> {title}</span><span className="text-xs text-muted-foreground">{desc}</span></span>
    </label>
  );
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground"><strong>{row.productName}</strong> — rakip: {row.targetName}</p>
      <Opt v="below" icon={ArrowDown} title="Fiyatın Altına Gir" desc="Rakip fiyatının belirtilen % altına inilir (marj tabanı korunur)." />
      <Opt v="above" icon={ArrowUp} title="Fiyatın Üstüne Çık" desc="Rakip fiyatının belirtilen % üstüne çıkılır." />
      <Opt v="close" icon={PackageX} title="Sistemden kaldırırsa ürünü kapat" desc="Rakip sayfası 404 olursa (ürünü kaldırırsa) ürününüz kapatılır (stok 0)." />
      {kind !== "close" && (
        <div className="flex items-center gap-2"><span className="text-sm">Yüzde (%)</span><Input type="number" step="0.1" value={percent} onChange={(e) => setPercent(e.target.value)} className="h-8 w-24" /></div>
      )}
      <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" size="sm" onClick={onDone}>Vazgeç</Button><Button size="sm" onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Oluştur</Button></div>
    </div>
  );
}
