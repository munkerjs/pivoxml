"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Plus, Play, Trash2, Pencil } from "lucide-react";
import type { ScrapeTargetRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/Modal";
import { getTargets, saveTarget, removeTarget, runTargetNow } from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm";
const FIELDS: { key: string; label: string }[] = [
  { key: "brand", label: "Marka" }, { key: "breadcrumb", label: "Kategori (breadcrumb)" }, { key: "price", label: "Fiyat" },
  { key: "salePrice", label: "İndirimli Fiyat" }, { key: "sku", label: "SKU" }, { key: "stock", label: "Stok" },
];

export function Targets() {
  const [rows, setRows] = React.useState<ScrapeTargetRow[] | null>(null);
  const [edit, setEdit] = React.useState<ScrapeTargetRow | null | "new">(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const load = React.useCallback(async () => setRows(await getTargets()), []);
  React.useEffect(() => { load(); }, [load]);

  const act = async (k: string, fn: () => Promise<{ ok: boolean }>, ok: string) => {
    setBusy(k); const r = await fn(); setBusy(null);
    if (r.ok) { toast.success(ok); load(); } else toast.error("İşlem başarısız");
  };

  if (rows === null) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-3">
      <div className="flex justify-end"><Button size="sm" onClick={() => setEdit("new")}><Plus className="size-4" /> Rakip Site Ekle</Button></div>
      {rows.length === 0 ? <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">Henüz rakip site yok.</p> : (
        <div className="divide-y rounded-lg border">
          {rows.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2"><span className="font-medium">{t.name}</span>
                  {t.health === "failing" && <Badge variant="destructive">Sorunlu</Badge>}
                  <Badge variant="secondary">{t.uaPreset}</Badge></div>
                <div className="truncate text-xs text-muted-foreground">{t.baseUrl} · {t.cron === "manual" ? "manuel" : t.cron}{t.lastRunAt ? ` · son: ${new Date(t.lastRunAt).toLocaleString("tr-TR")}` : ""}</div>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => act(t.id, () => runTargetNow(t.id), "Çekim kuyruğa alındı")}><Play className="size-4" /></Button>
                <Button size="sm" variant="ghost" onClick={() => setEdit(t)}><Pencil className="size-4" /></Button>
                <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => act(t.id, () => removeTarget(t.id), "Silindi")}><Trash2 className="size-4" /></Button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Modal open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "Rakip Site Ekle" : "Rakip Site Düzenle"} className="max-w-2xl">
        {edit !== null && <TargetForm row={edit === "new" ? null : edit} onDone={() => { setEdit(null); load(); }} />}
      </Modal>
    </div>
  );
}

function TargetForm({ row, onDone }: { row: ScrapeTargetRow | null; onDone: () => void }) {
  const [f, setF] = React.useState<Record<string, string>>(() => {
    const base: Record<string, string> = { name: row?.name ?? "", baseUrl: row?.baseUrl ?? "", uaPreset: row?.uaPreset ?? "chrome", uaCustom: row?.uaCustom ?? "", cron: row?.cron ?? "manual", scheduleActive: row?.scheduleActive ? "1" : "" };
    for (const x of FIELDS) { base[`${x.key}Sel`] = (row as unknown as Record<string, string>)?.[`${x.key}Sel`] ?? ""; base[`${x.key}Type`] = (row as unknown as Record<string, string>)?.[`${x.key}Type`] ?? "css"; }
    return base;
  });
  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  const [saving, setSaving] = React.useState(false);
  const submit = async () => {
    if (!f.name.trim()) { toast.error("Ad gerekli"); return; }
    setSaving(true);
    const input = {
      name: f.name.trim(), baseUrl: f.baseUrl.trim(), uaPreset: f.uaPreset as "chrome", uaCustom: f.uaCustom || null,
      cron: f.cron || "manual", scheduleActive: !!f.scheduleActive,
      ...Object.fromEntries(FIELDS.flatMap((x) => [[`${x.key}Sel`, f[`${x.key}Sel`] || null], [`${x.key}Type`, f[`${x.key}Type`]]])),
    } as Parameters<typeof saveTarget>[1];
    const r = await saveTarget(row?.id ?? null, input);
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); onDone(); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>Ad *</Label><Input value={f.name} onChange={(e) => set("name", e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Base URL</Label><Input value={f.baseUrl} onChange={(e) => set("baseUrl", e.target.value)} placeholder="https://rakip.com" /></div>
        <div className="space-y-1.5"><Label>User-Agent</Label>
          <select className={sel} value={f.uaPreset} onChange={(e) => set("uaPreset", e.target.value)}>
            <option value="chrome">Chrome (masaüstü)</option><option value="googlebot">Googlebot</option><option value="bingbot">Bingbot</option><option value="custom">Özel</option>
          </select></div>
        {f.uaPreset === "custom" && <div className="space-y-1.5"><Label>Özel UA</Label><Input value={f.uaCustom} onChange={(e) => set("uaCustom", e.target.value)} /></div>}
        <div className="space-y-1.5"><Label>Cron (manuel için &quot;manual&quot;)</Label><Input value={f.cron} onChange={(e) => set("cron", e.target.value)} placeholder="0 */6 * * *" /></div>
        <div className="flex items-end pb-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.scheduleActive} onChange={(e) => set("scheduleActive", e.target.checked ? "1" : "")} className="size-4" /> Zamanlama aktif</label></div>
      </div>
      <div className="rounded-lg border p-3">
        <p className="mb-2 text-sm font-medium">Selector&apos;lar (CSS veya XPath)</p>
        <div className="grid gap-2">
          {FIELDS.map((x) => (
            <div key={x.key} className="grid grid-cols-[130px_1fr_90px] items-center gap-2">
              <Label className="text-xs">{x.label}</Label>
              <Input value={f[`${x.key}Sel`]} onChange={(e) => set(`${x.key}Sel`, e.target.value)} placeholder=".price / //span[@class]" className="h-8" />
              <select className={sel + " h-8"} value={f[`${x.key}Type`]} onChange={(e) => set(`${x.key}Type`, e.target.value)}><option value="css">CSS</option><option value="xpath">XPath</option></select>
            </div>
          ))}
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" onClick={onDone}>Vazgeç</Button><Button disabled={saving} onClick={submit}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button></div>
    </div>
  );
}
