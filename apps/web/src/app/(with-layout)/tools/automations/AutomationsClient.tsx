"use client";
// Sipariş Otomasyonları: liste + koşul/aksiyon kural yazarı (modal). Serbest kural motoru.
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Zap, Trash2, Pencil, Bell, Store, ArrowRight } from "lucide-react";
import type { OrderAutomationRow, AutomationInput, AutomationCondition, AutomationAction } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import {
  AUTOMATION_FIELDS, OPS_BY_TYPE, SOURCE_OPTIONS, STATUS_OPTIONS, fieldType, type FieldType,
} from "@/lib/orders/automation-catalog";
import { saveAutomation, toggleAutomation, removeAutomation } from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
const LEVELS: { v: "info" | "success" | "warning" | "error"; label: string }[] = [
  { v: "info", label: "Bilgi" }, { v: "success", label: "Başarılı" }, { v: "warning", label: "Uyarı" }, { v: "error", label: "Kritik" },
];
const fieldLabel = (k: string) => AUTOMATION_FIELDS.find((f) => f.key === k)?.label ?? k;
const opLabel = (t: FieldType, op: string) => OPS_BY_TYPE[t]?.find((o) => o.op === op)?.label ?? op;

function condText(c: AutomationCondition): string {
  const t = fieldType(c.field) ?? "text";
  const opl = opLabel(t, c.op);
  if (t === "bool") return `${fieldLabel(c.field)}: ${opl}`;
  let val = c.value;
  if (t === "source") val = SOURCE_OPTIONS.find((o) => o.value === c.value)?.label ?? c.value;
  if (t === "status") val = STATUS_OPTIONS.find((o) => o.value === c.value)?.label ?? c.value;
  return `${fieldLabel(c.field)} ${opl} ${val}`;
}
const actText = (a: AutomationAction): string =>
  a.type === "forward_to_shop" ? "Eşleşen dükkâna otomatik ilet" : `Bildirim gönder${a.title ? ` — "${a.title}"` : ""}`;

const emptyCond = (): AutomationCondition => ({ field: "total", op: "gt", value: "" });
const emptyAction = (): AutomationAction => ({ type: "notify", level: "warning", title: "", body: "" });

export function AutomationsClient({ automations }: { automations: OrderAutomationRow[] }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<OrderAutomationRow | "new" | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const toggle = async (a: OrderAutomationRow, enabled: boolean) => {
    setBusy(a.id);
    const r = await toggleAutomation(a.id, enabled);
    setBusy(null);
    if (!r.ok) { toast.error(r.error); return; }
    router.refresh();
  };
  const del = async (a: OrderAutomationRow) => {
    if (!(await confirmDialog({ text: `"${a.name}" otomasyonu silinsin mi?`, danger: true, confirmText: "Sil" }))) return;
    const r = await removeAutomation(a.id);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("Silindi"); router.refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{automations.length} otomasyon tanımlı</p>
        <Button onClick={() => setEditing("new")}><Plus className="size-4" /> Yeni Otomasyon</Button>
      </div>

      {automations.length === 0 ? (
        <div className="rounded-lg border border-dashed py-14 text-center">
          <Zap className="mx-auto mb-3 size-8 text-muted-foreground" />
          <p className="font-medium">Henüz otomasyon yok</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            Sipariş koşullarına göre otomatik bildirim üretin veya eşleşen siparişleri dükkâna iletin.
          </p>
          <Button className="mt-4" onClick={() => setEditing("new")}><Plus className="size-4" /> Yeni Otomasyon</Button>
        </div>
      ) : (
        <div className="space-y-3">
          {automations.map((a) => (
            <div key={a.id} className="rounded-lg border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{a.name}</span>
                    <Badge variant={a.enabled ? "default" : "secondary"}>{a.enabled ? "Aktif" : "Pasif"}</Badge>
                    <Badge variant="outline">{a.logic === "or" ? "Herhangi biri" : "Tümü"}</Badge>
                    {a.fireCount > 0 && <span className="text-xs text-muted-foreground">{a.fireCount}× tetiklendi</span>}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {a.conditions.map((c, i) => (
                      <span key={i} className="rounded bg-muted px-2 py-0.5 text-xs">{condText(c)}</span>
                    ))}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <ArrowRight className="size-3.5" />
                    {a.actions.map((ac, i) => (
                      <span key={i} className="inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-0.5 text-primary">
                        {ac.type === "forward_to_shop" ? <Store className="size-3" /> : <Bell className="size-3" />}
                        {actText(ac)}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Switch checked={a.enabled} disabled={busy === a.id} onCheckedChange={(v) => toggle(a, v)} />
                  <Button size="icon" variant="ghost" onClick={() => setEditing(a)}><Pencil className="size-4" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => del(a)}><Trash2 className="size-4 text-destructive" /></Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <AutomationForm
          initial={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); router.refresh(); }}
        />
      )}
    </div>
  );
}

function AutomationForm({ initial, onClose, onSaved }: { initial: OrderAutomationRow | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = React.useState(initial?.name ?? "");
  const [enabled, setEnabled] = React.useState(initial?.enabled ?? true);
  const [logic, setLogic] = React.useState<"and" | "or">(initial?.logic ?? "and");
  const [conditions, setConditions] = React.useState<AutomationCondition[]>(initial?.conditions.length ? initial.conditions : [emptyCond()]);
  const [actions, setActions] = React.useState<AutomationAction[]>(initial?.actions.length ? initial.actions : [emptyAction()]);
  const [saving, setSaving] = React.useState(false);

  const setCond = (i: number, patch: Partial<AutomationCondition>) =>
    setConditions((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const onFieldChange = (i: number, field: string) => {
    const t = fieldType(field) ?? "text";
    const firstOp = OPS_BY_TYPE[t][0].op;
    setConditions((cs) => cs.map((c, j) => (j === i ? { field, op: firstOp, value: t === "bool" ? "" : c.value } : c)));
  };
  const setAct = (i: number, patch: Partial<AutomationAction>) =>
    setActions((as) => as.map((a, j) => (j === i ? { ...a, ...patch } : a)));

  const save = async () => {
    setSaving(true);
    const input: AutomationInput = { name: name.trim(), enabled, logic, conditions, actions };
    const r = await saveAutomation(initial?.id ?? null, input);
    setSaving(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(initial ? "Güncellendi" : "Otomasyon oluşturuldu");
    onSaved();
  };

  return (
    <Modal open onClose={onClose} title={initial ? "Otomasyonu Düzenle" : "Yeni Otomasyon"} className="max-w-3xl">
      <div className="space-y-5">
        <div>
          <Label>Kural Adı *</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ör. Yüksek tutarlı sipariş uyarısı" />
        </div>

        {/* KOŞULLAR */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <Label className="mb-0">Koşullar</Label>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground">Eşleşme:</span>
              <select className="h-8 rounded-md border border-input bg-background px-2 text-xs" value={logic} onChange={(e) => setLogic(e.target.value as "and" | "or")}>
                <option value="and">Tümü sağlanmalı (VE)</option>
                <option value="or">Herhangi biri (VEYA)</option>
              </select>
            </div>
          </div>
          <div className="space-y-2">
            {conditions.map((c, i) => {
              const t = fieldType(c.field) ?? "text";
              return (
                <div key={i} className="flex items-center gap-2">
                  <select className={sel} value={c.field} onChange={(e) => onFieldChange(i, e.target.value)}>
                    {AUTOMATION_FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                  </select>
                  <select className={`${sel} max-w-[9rem]`} value={c.op} onChange={(e) => setCond(i, { op: e.target.value })}>
                    {OPS_BY_TYPE[t].map((o) => <option key={o.op} value={o.op}>{o.label}</option>)}
                  </select>
                  {t === "bool" ? (
                    <span className="flex-1 text-xs text-muted-foreground">— değer gerekmez</span>
                  ) : t === "source" ? (
                    <select className={sel} value={c.value} onChange={(e) => setCond(i, { value: e.target.value })}>
                      <option value="">Seçin…</option>
                      {SOURCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  ) : t === "status" ? (
                    <select className={sel} value={c.value} onChange={(e) => setCond(i, { value: e.target.value })}>
                      <option value="">Seçin…</option>
                      {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  ) : (
                    <Input
                      type={t === "number" ? "number" : "text"} value={c.value}
                      onChange={(e) => setCond(i, { value: e.target.value })}
                      placeholder={t === "number" ? "0" : (c.op === "in" ? "a, b, c" : "değer")}
                    />
                  )}
                  <Button size="icon" variant="ghost" onClick={() => setConditions((cs) => cs.filter((_, j) => j !== i))} disabled={conditions.length === 1}>
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </div>
              );
            })}
          </div>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => setConditions((cs) => [...cs, emptyCond()])}>
            <Plus className="size-4" /> Koşul ekle
          </Button>
        </div>

        {/* AKSİYONLAR */}
        <div>
          <Label className="mb-2">Aksiyonlar</Label>
          <div className="space-y-3">
            {actions.map((a, i) => (
              <div key={i} className="rounded-md border p-3">
                <div className="flex items-center gap-2">
                  <select className={`${sel} max-w-[16rem]`} value={a.type} onChange={(e) => setAct(i, { type: e.target.value as AutomationAction["type"] })}>
                    <option value="notify">Bildirim gönder</option>
                    <option value="forward_to_shop">Eşleşen dükkâna otomatik ilet</option>
                  </select>
                  <Button size="icon" variant="ghost" className="ml-auto" onClick={() => setActions((as) => as.filter((_, j) => j !== i))} disabled={actions.length === 1}>
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </div>
                {a.type === "notify" ? (
                  <div className="mt-2 space-y-2">
                    <div className="flex items-center gap-2">
                      <Label className="mb-0 w-16 text-xs">Önem</Label>
                      <select className={`${sel} max-w-[10rem]`} value={a.level ?? "warning"} onChange={(e) => setAct(i, { level: e.target.value as AutomationAction["level"] })}>
                        {LEVELS.map((l) => <option key={l.v} value={l.v}>{l.label}</option>)}
                      </select>
                    </div>
                    <Input value={a.title ?? ""} onChange={(e) => setAct(i, { title: e.target.value })} placeholder="Başlık (boşsa kural adı) — örn. Yüksek tutarlı sipariş" />
                    <Input value={a.body ?? ""} onChange={(e) => setAct(i, { body: e.target.value })} placeholder="Mesaj (boşsa sipariş özeti)" />
                    <p className="text-xs text-muted-foreground">Yer tutucular: <code>{"{no} {total} {profit} {commission} {source} {status} {customer}"}</code></p>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Siparişteki barkod/SKU'su eşleşen kalemler ilgili dükkâna sipariş olarak iletilir (dükkân panelinde bildirim + onay). Yalnız Dükkân Portalı aktifse çalışır.
                  </p>
                )}
              </div>
            ))}
          </div>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => setActions((as) => [...as, emptyAction()])}>
            <Plus className="size-4" /> Aksiyon ekle
          </Button>
        </div>

        <div className="flex items-center gap-2 border-t pt-3">
          <Switch id="autoEnabled" checked={enabled} onCheckedChange={setEnabled} />
          <Label htmlFor="autoEnabled" className="mb-0">Aktif</Label>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" onClick={onClose}>İptal</Button>
            <Button onClick={save} disabled={saving || !name.trim()}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
