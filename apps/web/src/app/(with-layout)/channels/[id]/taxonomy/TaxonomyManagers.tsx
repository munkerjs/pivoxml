"use client";
import React from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Loader2, RefreshCw, ListTree } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/Modal";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { confirmDialog } from "@/lib/confirm";
import {
  listWooCategories, saveWooCategory, deleteWooCategory, type WooCat,
  listWooBrands, saveWooBrand, deleteWooBrand, type WooBrand,
  listWooAttributes, saveWooAttribute, deleteWooAttribute, type WooAttr,
  listWooAttributeTerms, saveWooAttributeTerm, deleteWooAttributeTerm, type WooTermRow,
} from "../taxonomyActions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";
const ta = "min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

function useList<T>(load: () => Promise<{ ok: boolean; items?: T[]; error?: string }>) {
  const [rows, setRows] = React.useState<T[]>([]);
  const [loading, setLoading] = React.useState(true);
  const reload = React.useCallback(async () => {
    setLoading(true);
    const r = await load();
    setLoading(false);
    if (r.ok) setRows(r.items ?? []); else { setRows([]); toast.error(r.error ?? "Yüklenemedi"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useEffect(() => { reload(); }, [reload]);
  return { rows, loading, reload };
}

function Spinner() { return <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>; }
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>; }
function Toolbar({ q, setQ, onNew, onReload, newLabel }: { q: string; setQ: (v: string) => void; onNew: () => void; onReload: () => void; newLabel: string }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ara…" className="max-w-xs" />
      <Button variant="outline" size="sm" onClick={onReload}><RefreshCw className="size-4" /></Button>
      <Button size="sm" className="ml-auto" onClick={onNew}><Plus className="size-4" /> {newLabel}</Button>
    </div>
  );
}
const match = (q: string, ...vals: string[]) => vals.join(" ").toLowerCase().includes(q.trim().toLowerCase());

// ————————————————————————————————— Kategoriler —————————————————————————————————
export function CategoryManager({ channelId }: { channelId: string }) {
  const { rows, loading, reload } = useList<WooCat>(() => listWooCategories(channelId));
  const [q, setQ] = React.useState("");
  const [draft, setDraft] = React.useState<Partial<WooCat> | null>(null);
  const [saving, setSaving] = React.useState(false);
  const shown = rows.filter((r) => match(q, r.name, r.slug));
  const catName = (id: number) => rows.find((r) => r.id === id)?.name ?? "—";

  const save = async () => {
    if (!draft?.name?.trim()) return;
    setSaving(true);
    const r = await saveWooCategory(channelId, { id: draft.id, name: draft.name, slug: draft.slug, parent: draft.parent ?? 0, description: draft.description ?? "", display: draft.display || "default" });
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); setDraft(null); reload(); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  const del = async (r: WooCat) => {
    if (!(await confirmDialog({ text: `"${r.name}" kategorisi silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
    const res = await deleteWooCategory(channelId, r.id);
    if (res.ok) { toast.success("Silindi"); reload(); } else toast.error(res.error ?? "Silinemedi");
  };

  if (loading) return <Spinner />;
  return (
    <div>
      <Toolbar q={q} setQ={setQ} onNew={() => setDraft({ name: "", parent: 0, display: "default" })} onReload={reload} newLabel="Yeni Kategori" />
      <div className="rounded-lg border"><Table>
        <TableHeader><TableRow><TableHead>Ad</TableHead><TableHead>Slug</TableHead><TableHead>Üst</TableHead><TableHead className="text-right">Ürün</TableHead><TableHead className="text-right">İşlem</TableHead></TableRow></TableHeader>
        <TableBody>
          {shown.length === 0 ? <TableRow><TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">Kayıt yok.</TableCell></TableRow>
            : shown.map((r) => (
              <TableRow key={r.id}>
                <TableCell><button type="button" className="font-medium text-primary hover:underline" onClick={() => setDraft(r)}>{r.name}</button></TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{r.slug}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{r.parent ? catName(r.parent) : "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{r.count}</TableCell>
                <TableCell className="text-right whitespace-nowrap"><Button variant="ghost" size="sm" onClick={() => setDraft(r)}><Pencil className="size-4" /></Button><Button variant="ghost" size="sm" className="text-destructive" onClick={() => del(r)}><Trash2 className="size-4" /></Button></TableCell>
              </TableRow>
            ))}
        </TableBody>
      </Table></div>
      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Kategori Düzenle" : "Yeni Kategori"}>
        {draft && (
          <div className="space-y-3">
            <Field label="Ad"><Input value={draft.name ?? ""} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Slug (opsiyonel)"><Input value={draft.slug ?? ""} onChange={(e) => setDraft({ ...draft, slug: e.target.value })} placeholder="otomatik" /></Field>
            <Field label="Üst Kategori"><select className={sel} value={String(draft.parent ?? 0)} onChange={(e) => setDraft({ ...draft, parent: Number(e.target.value) })}><option value="0">— Yok —</option>{rows.filter((r) => r.id !== draft.id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
            <Field label="Açıklama"><textarea className={ta} value={draft.description ?? ""} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
            <Field label="Görünüm"><select className={sel} value={draft.display || "default"} onChange={(e) => setDraft({ ...draft, display: e.target.value })}><option value="default">Varsayılan</option><option value="products">Ürünler</option><option value="subcategories">Alt kategoriler</option><option value="both">İkisi</option></select></Field>
            <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" onClick={() => setDraft(null)}>Vazgeç</Button><Button disabled={saving || !draft.name?.trim()} onClick={save}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button></div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ————————————————————————————————— Markalar —————————————————————————————————
export function BrandManager({ channelId }: { channelId: string }) {
  const { rows, loading, reload } = useList<WooBrand>(() => listWooBrands(channelId));
  const [q, setQ] = React.useState("");
  const [draft, setDraft] = React.useState<Partial<WooBrand> | null>(null);
  const [saving, setSaving] = React.useState(false);
  const shown = rows.filter((r) => match(q, r.name, r.slug));

  const save = async () => {
    if (!draft?.name?.trim()) return;
    setSaving(true);
    const r = await saveWooBrand(channelId, { id: draft.id, name: draft.name, slug: draft.slug, description: draft.description ?? "" });
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); setDraft(null); reload(); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  const del = async (r: WooBrand) => {
    if (!(await confirmDialog({ text: `"${r.name}" markası silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
    const res = await deleteWooBrand(channelId, r.id);
    if (res.ok) { toast.success("Silindi"); reload(); } else toast.error(res.error ?? "Silinemedi");
  };

  if (loading) return <Spinner />;
  return (
    <div>
      <Toolbar q={q} setQ={setQ} onNew={() => setDraft({ name: "" })} onReload={reload} newLabel="Yeni Marka" />
      <div className="rounded-lg border"><Table>
        <TableHeader><TableRow><TableHead>Ad</TableHead><TableHead>Slug</TableHead><TableHead className="text-right">Ürün</TableHead><TableHead className="text-right">İşlem</TableHead></TableRow></TableHeader>
        <TableBody>
          {shown.length === 0 ? <TableRow><TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">Kayıt yok.</TableCell></TableRow>
            : shown.map((r) => (
              <TableRow key={r.id}>
                <TableCell><button type="button" className="font-medium text-primary hover:underline" onClick={() => setDraft(r)}>{r.name}</button></TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{r.slug}</TableCell>
                <TableCell className="text-right tabular-nums">{r.count}</TableCell>
                <TableCell className="text-right whitespace-nowrap"><Button variant="ghost" size="sm" onClick={() => setDraft(r)}><Pencil className="size-4" /></Button><Button variant="ghost" size="sm" className="text-destructive" onClick={() => del(r)}><Trash2 className="size-4" /></Button></TableCell>
              </TableRow>
            ))}
        </TableBody>
      </Table></div>
      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Marka Düzenle" : "Yeni Marka"}>
        {draft && (
          <div className="space-y-3">
            <Field label="Ad"><Input value={draft.name ?? ""} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Slug (opsiyonel)"><Input value={draft.slug ?? ""} onChange={(e) => setDraft({ ...draft, slug: e.target.value })} placeholder="otomatik" /></Field>
            <Field label="Açıklama"><textarea className={ta} value={draft.description ?? ""} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
            <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" onClick={() => setDraft(null)}>Vazgeç</Button><Button disabled={saving || !draft.name?.trim()} onClick={save}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button></div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ————————————————————————————————— Nitelikler —————————————————————————————————
export function AttributeManager({ channelId }: { channelId: string }) {
  const { rows, loading, reload } = useList<WooAttr>(() => listWooAttributes(channelId));
  const [q, setQ] = React.useState("");
  const [draft, setDraft] = React.useState<Partial<WooAttr> | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [termsAttr, setTermsAttr] = React.useState<WooAttr | null>(null);
  const shown = rows.filter((r) => match(q, r.name, r.slug));

  const save = async () => {
    if (!draft?.name?.trim()) return;
    setSaving(true);
    const r = await saveWooAttribute(channelId, { id: draft.id, name: draft.name, slug: draft.slug, type: draft.type || "select", orderBy: draft.orderBy || "menu_order", hasArchives: !!draft.hasArchives });
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); setDraft(null); reload(); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  const del = async (r: WooAttr) => {
    if (!(await confirmDialog({ text: `"${r.name}" niteliği (ve terimleri) silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
    const res = await deleteWooAttribute(channelId, r.id);
    if (res.ok) { toast.success("Silindi"); reload(); } else toast.error(res.error ?? "Silinemedi");
  };

  if (loading) return <Spinner />;
  return (
    <div>
      <Toolbar q={q} setQ={setQ} onNew={() => setDraft({ name: "", type: "select", orderBy: "menu_order", hasArchives: false })} onReload={reload} newLabel="Yeni Nitelik" />
      <div className="rounded-lg border"><Table>
        <TableHeader><TableRow><TableHead>Ad</TableHead><TableHead>Slug</TableHead><TableHead>Tip</TableHead><TableHead className="text-right">İşlem</TableHead></TableRow></TableHeader>
        <TableBody>
          {shown.length === 0 ? <TableRow><TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">Kayıt yok.</TableCell></TableRow>
            : shown.map((r) => (
              <TableRow key={r.id}>
                <TableCell><button type="button" className="font-medium text-primary hover:underline" onClick={() => setDraft(r)}>{r.name}</button></TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{r.slug}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{r.type}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button variant="ghost" size="sm" onClick={() => setTermsAttr(r)} title="Terimler"><ListTree className="size-4" /> Terimler</Button>
                  <Button variant="ghost" size="sm" onClick={() => setDraft(r)}><Pencil className="size-4" /></Button>
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => del(r)}><Trash2 className="size-4" /></Button>
                </TableCell>
              </TableRow>
            ))}
        </TableBody>
      </Table></div>

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Nitelik Düzenle" : "Yeni Nitelik"}>
        {draft && (
          <div className="space-y-3">
            <Field label="Ad"><Input value={draft.name ?? ""} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Slug (opsiyonel)"><Input value={draft.slug ?? ""} onChange={(e) => setDraft({ ...draft, slug: e.target.value })} placeholder="otomatik" /></Field>
            <Field label="Tip"><select className={sel} value={draft.type || "select"} onChange={(e) => setDraft({ ...draft, type: e.target.value })}><option value="select">Seçim (select)</option><option value="text">Metin (text)</option></select></Field>
            <Field label="Varsayılan Sıralama"><select className={sel} value={draft.orderBy || "menu_order"} onChange={(e) => setDraft({ ...draft, orderBy: e.target.value })}><option value="menu_order">Özel sıra</option><option value="name">Ada göre</option><option value="name_num">Ada göre (sayısal)</option><option value="id">ID</option></select></Field>
            <label className="flex items-center gap-2 text-sm"><Switch checked={!!draft.hasArchives} onCheckedChange={(v) => setDraft({ ...draft, hasArchives: v })} /> Arşiv sayfaları etkin</label>
            <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" onClick={() => setDraft(null)}>Vazgeç</Button><Button disabled={saving || !draft.name?.trim()} onClick={save}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button></div>
          </div>
        )}
      </Modal>

      <Modal open={!!termsAttr} onClose={() => setTermsAttr(null)} title={termsAttr ? `Terimler — ${termsAttr.name}` : "Terimler"} className="max-w-2xl">
        {termsAttr && <TermsPanel channelId={channelId} attrId={termsAttr.id} />}
      </Modal>
    </div>
  );
}

function TermsPanel({ channelId, attrId }: { channelId: string; attrId: number }) {
  const { rows, loading, reload } = useList<WooTermRow>(() => listWooAttributeTerms(channelId, attrId));
  const [draft, setDraft] = React.useState<Partial<WooTermRow>>({ name: "" });
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    if (!draft.name?.trim()) return;
    setSaving(true);
    const r = await saveWooAttributeTerm(channelId, attrId, { id: draft.id, name: draft.name, slug: draft.slug, description: draft.description ?? "" });
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); setDraft({ name: "" }); reload(); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  const del = async (r: WooTermRow) => {
    if (!(await confirmDialog({ text: `"${r.name}" terimi silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
    const res = await deleteWooAttributeTerm(channelId, attrId, r.id);
    if (res.ok) { toast.success("Silindi"); if (draft.id === r.id) setDraft({ name: "" }); reload(); } else toast.error(res.error ?? "Silinemedi");
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border">
        {loading ? <Spinner /> : (
          <Table>
            <TableHeader><TableRow><TableHead>Ad</TableHead><TableHead>Slug</TableHead><TableHead className="text-right">Ürün</TableHead><TableHead className="text-right">İşlem</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.length === 0 ? <TableRow><TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">Terim yok.</TableCell></TableRow>
                : rows.map((r) => (
                  <TableRow key={r.id} className={draft.id === r.id ? "bg-primary/5" : ""}>
                    <TableCell><button type="button" className="font-medium text-primary hover:underline" onClick={() => setDraft(r)}>{r.name}</button></TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{r.slug}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.count}</TableCell>
                    <TableCell className="text-right whitespace-nowrap"><Button variant="ghost" size="sm" onClick={() => setDraft(r)}><Pencil className="size-4" /></Button><Button variant="ghost" size="sm" className="text-destructive" onClick={() => del(r)}><Trash2 className="size-4" /></Button></TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        )}
      </div>
      <div className="space-y-3 rounded-lg border p-3">
        <p className="text-sm font-medium">{draft.id ? "Terimi düzenle" : "Yeni terim ekle"}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Ad"><Input value={draft.name ?? ""} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
          <Field label="Slug (opsiyonel)"><Input value={draft.slug ?? ""} onChange={(e) => setDraft({ ...draft, slug: e.target.value })} placeholder="otomatik" /></Field>
        </div>
        <Field label="Açıklama"><textarea className={ta} value={draft.description ?? ""} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
        <div className="flex justify-end gap-2">
          {draft.id && <Button variant="outline" size="sm" onClick={() => setDraft({ name: "" })}>Vazgeç</Button>}
          <Button size="sm" disabled={saving || !draft.name?.trim()} onClick={save}>{saving ? <Loader2 className="size-4 animate-spin" /> : draft.id ? null : <Plus className="size-4" />} {draft.id ? "Güncelle" : "Ekle"}</Button>
        </div>
      </div>
    </div>
  );
}
