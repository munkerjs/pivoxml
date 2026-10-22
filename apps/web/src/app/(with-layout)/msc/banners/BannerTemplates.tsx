"use client";
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Search, Sparkles, Settings2, Copy, Trash2, Loader2, ImageIcon } from "lucide-react";
import type { BannerTemplateRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { createTemplateAction, duplicateTemplateAction, deleteTemplateAction, type BannerSiteOption } from "./actions";
import { SizePicker } from "./SizePicker";

const sel = "h-9 w-full rounded-md border bg-background px-2 text-sm";

export function BannerTemplates({ initial, sites }: { initial: BannerTemplateRow[]; sites: BannerSiteOption[] }) {
  const router = useRouter();
  const [rows, setRows] = React.useState(initial);
  const [q, setQ] = React.useState("");
  const [sort, setSort] = React.useState<"updated" | "name" | "count">("updated");
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [form, setForm] = React.useState({ name: "", channelId: sites[0]?.id ?? "", width: 1920, height: 1080 });

  const shown = React.useMemo(() => {
    const t = q.trim().toLocaleLowerCase("tr-TR");
    const list = rows.filter((r) => !t || `${r.name} ${r.channelName ?? ""}`.toLocaleLowerCase("tr-TR").includes(t));
    return [...list].sort((a, b) => sort === "name" ? a.name.localeCompare(b.name, "tr") : sort === "count" ? b.bannerCount - a.bannerCount : b.updatedAt.localeCompare(a.updatedAt));
  }, [rows, q, sort]);

  const create = async () => {
    setBusy("create");
    const r = await createTemplateAction(form);
    setBusy(null);
    if (!r.ok) { toast.error(r.error); return; }
    router.push(`/msc/banners/${r.id}?tab=ayarlar`);
  };
  const duplicate = async (id: string) => {
    setBusy(id);
    const r = await duplicateTemplateAction(id);
    setBusy(null);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("Şablon kopyalandı.");
    router.push(`/msc/banners/${r.id}?tab=ayarlar`);
  };
  const remove = async (row: BannerTemplateRow) => {
    if (!(await confirmDialog({ title: "Şablonu sil", text: `"${row.name}" şablonu ve ${row.bannerCount} banner galeriden silinecek.`, confirmText: "Sil", danger: true }))) return;
    setBusy(row.id);
    const r = await deleteTemplateAction(row.id);
    setBusy(null);
    if (!r.ok) { toast.error(r.error); return; }
    setRows((rs) => rs.filter((x) => x.id !== row.id));
    toast.success("Şablon silindi.");
  };

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-muted-foreground">
        Her site için bir tasarım dili (şablon) oluşturun: örnek banner&apos;larınızı yükleyin, AI renkleri, yazı tarzını ve yerleşimi çıkarsın.
        Sonra ürün seçip aynı tarzda yeni banner&apos;lar üretin — tasarımı değiştirmediğiniz sürece hepsi aynı seriden görünür.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input className="h-9 pl-8" placeholder="Şablon / site ara…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className={`${sel} w-auto`} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sırala">
          <option value="updated">Son güncellenen</option>
          <option value="name">Ada göre</option>
          <option value="count">Banner sayısı</option>
        </select>
        <Button size="sm" className="ml-auto" onClick={() => setOpen(true)}><Plus className="size-4" /> Yeni Şablon</Button>
      </div>

      {shown.length === 0 ? (
        <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          {rows.length ? "Aramayla eşleşen şablon yok." : "Henüz şablon yok. “Yeni Şablon” ile sitenizin banner tasarım dilini tanımlayın."}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((t) => {
            const refs = (t.settings as { references?: string[] }).references ?? [];
            const thumb = t.lastBannerUrl ?? refs[0] ?? null;
            return (
              <div key={t.id} className="overflow-hidden rounded-lg border bg-card">
                <Link href={`/msc/banners/${t.id}`} className="block bg-muted/40" style={{ aspectRatio: `${t.width} / ${t.height}`, maxHeight: 220 }}>
                  {thumb
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={thumb} alt="" className="size-full object-cover" loading="lazy" />
                    : <div className="flex size-full items-center justify-center text-muted-foreground"><ImageIcon className="size-8" /></div>}
                </Link>
                <div className="space-y-2 p-3">
                  <div>
                    <Link href={`/msc/banners/${t.id}`} className="font-semibold hover:underline">{t.name}</Link>
                    <div className="text-xs text-muted-foreground">{t.channelName ?? "Site seçilmedi"} · {t.width}×{t.height} · {t.bannerCount} banner · {refs.length} referans</div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" asChild><Link href={`/msc/banners/${t.id}?tab=uretim`}><Sparkles className="size-4" /> Üret</Link></Button>
                    <Button size="sm" variant="outline" asChild><Link href={`/msc/banners/${t.id}?tab=ayarlar`}><Settings2 className="size-4" /> Şablonu Düzenle</Link></Button>
                    <Button size="sm" variant="ghost" title="Kopyala" disabled={busy === t.id} onClick={() => duplicate(t.id)}>{busy === t.id ? <Loader2 className="size-4 animate-spin" /> : <Copy className="size-4" />}</Button>
                    <Button size="sm" variant="ghost" title="Sil" className="text-destructive" disabled={busy === t.id} onClick={() => remove(t)}><Trash2 className="size-4" /></Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Yeni banner şablonu" className="max-w-md">
        <div className="space-y-4">
          <div className="space-y-1.5"><Label>Şablon adı</Label><Input value={form.name} placeholder="ör. Faks Fotokopi — Ana sayfa slider" onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} autoFocus /></div>
          <div className="space-y-1.5">
            <Label>Site</Label>
            <select className={sel} value={form.channelId} onChange={(e) => setForm((f) => ({ ...f, channelId: e.target.value }))}>
              <option value="">— Site seçme —</option>
              {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5"><Label>Varsayılan ölçü</Label><SizePicker width={form.width} height={form.height} onChange={(w, h) => setForm((f) => ({ ...f, width: w, height: h }))} /></div>
          <p className="text-xs text-muted-foreground">Oluşturunca Ayarlar açılır: örnek banner&apos;ları yükleyip tasarım dilini tanımlarsınız.</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Vazgeç</Button>
            <Button onClick={create} disabled={busy === "create" || !form.name.trim()}>{busy === "create" ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Oluştur</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
