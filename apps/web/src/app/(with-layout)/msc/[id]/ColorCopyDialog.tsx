"use client";
// "Renk olarak çoğalt": manuel kartı seçilen renkler kadar kopyalar (her renk ayrı kart, kendi maliyeti/stoğu/SKU'su) ve hepsini
// aynı renk grubuna koyar. Kopyalar yayında değildir (İşlem Bekleyenler); yayınlamak kullanıcıdadır.
// Ürün detayı kartın <form>'u İÇİNDE: her düğme type="button".
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Copy, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/Modal";
import { swatchHex } from "@/lib/colorVariants/match";
import { colorCopyName, colorCopySku } from "@/lib/colorVariants/duplicate";
import { pushSummary } from "../variants/ColorGroupEditor";
import { duplicateAsColors, getColorCopyInfo, type ColorCopyInfo } from "../variants/actions";

type Row = { color: string; listPrice: string; stock: string; sku: string; skuTouched: boolean; barcode: string };

export function ColorCopyButton({ mscId, onDone }: { mscId: string; onDone: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [info, setInfo] = React.useState<ColorCopyInfo | null>(null);
  const [self, setSelf] = React.useState("");
  const [rows, setRows] = React.useState<Row[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<{ id: string; name: string }[] | null>(null);

  const blank = (i: ColorCopyInfo): Row => ({ color: "", listPrice: i.listPrice ?? "", stock: "0", sku: "", skuTouched: false, barcode: "" });
  const openDlg = async () => {
    setOpen(true); setDone(null); setInfo(null);
    try {
      const i = await getColorCopyInfo(mscId);
      setInfo(i); setSelf(i.selfColor); setRows([blank(i)]);
    } catch { setInfo({ ok: false, error: "Okunamadı.", manual: false, name: "", sku: null, listPrice: null, stock: 0, selfColor: "", groupColors: [] }); }
  };
  const upd = (i: number, k: keyof Row, v: string) => setRows((rs) => rs.map((r, j) => {
    if (j !== i) return r;
    const n = { ...r, [k]: v } as Row;
    if (k === "sku") n.skuTouched = true;
    if (k === "color" && !r.skuTouched) n.sku = colorCopySku(info?.sku, v) ?? "";
    return n;
  }));

  const save = async () => {
    if (!info) return;
    const list = rows.filter((r) => r.color.trim());
    if (!self.trim()) { toast.error("Bu ürünün rengini yazın."); return; }
    if (!list.length) { toast.error("En az bir renk girin."); return; }
    setBusy(true);
    try {
      const r = await duplicateAsColors(mscId, self, list.map((x) => ({
        color: x.color, listPrice: x.listPrice, stock: parseInt(x.stock) || 0, sku: x.sku || null, barcode: x.barcode || null,
        hex: swatchHex(x.color),
      })));
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`${r.created.length} renk eklendi. ${pushSummary(r.push)}`);
      setDone(r.created); onDone();
    } catch { toast.error("Çoğaltılamadı."); }
    finally { setBusy(false); }
  };

  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={openDlg}><Copy className="size-4" /> Renk olarak çoğalt</Button>
      <Modal open={open} onClose={() => !busy && setOpen(false)} title="Renk olarak çoğalt" className="max-w-3xl">
        {!info ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</div>
        ) : !info.ok ? (
          <p className="py-4 text-sm text-destructive">{info.error}</p>
        ) : !info.manual ? (
          <p className="py-4 text-sm text-muted-foreground">Yalnız manuel (XML&apos;siz) ürünler çoğaltılabilir. XML&apos;den gelen ürünlerin renklerini
            mevcut ürünlerden <strong>Elle grup</strong> ile eşleştirin.</p>
        ) : done ? (
          <div className="space-y-3 text-sm">
            <p>Yeni renk kartları açıldı ve bu ürünle aynı renk grubuna eklendi. Kartlar <strong>yayında değil</strong>: görsellerini
              kontrol edip İşlem Bekleyenler&apos;den yayınlayın.</p>
            <ul className="space-y-1">
              {done.map((c) => <li key={c.id}><Link href={`/msc/${c.id}`} className="underline" target="_blank">{c.name}</Link></li>)}
            </ul>
            <div className="flex justify-end"><Button type="button" onClick={() => setOpen(false)}>Kapat</Button></div>
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">Her renk ayrı bir manuel kart olur: kendi maliyeti, stoğu ve stok kodu. Açıklama, görseller, kategori,
              marka, ölçüler ve kâr ayarları bu üründen kopyalanır. Kartlar yayında olmadan açılır.</p>
            <div className="flex flex-wrap items-end gap-3">
              <label className="space-y-1">
                <span className="text-xs font-medium">Bu ürünün rengi *</span>
                <Input value={self} onChange={(e) => setSelf(e.target.value)} placeholder="Ör. Mavi" className="w-48" />
              </label>
              {info.groupColors.length > 0 && <p className="pb-2 text-xs text-muted-foreground">Gruptaki diğer renkler: {info.groupColors.join(", ")}</p>}
            </div>
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs">
                  <tr><th className="p-2">Renk *</th><th className="p-2">Maliyet (₺, KDV hariç)</th><th className="p-2">Stok</th><th className="p-2">Stok kodu</th><th className="p-2">Barkod</th><th /></tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} className="border-t align-top">
                      <td className="p-2">
                        <div className="flex items-center gap-2">
                          <span className="size-4 shrink-0 rounded-full border" style={{ background: swatchHex(r.color) ?? "transparent" }} />
                          <Input value={r.color} onChange={(e) => upd(i, "color", e.target.value)} placeholder="Ör. Kırmızı" className="w-32" />
                        </div>
                        {r.color.trim() && <p className="mt-1 max-w-[14rem] truncate text-xs text-muted-foreground" title={colorCopyName(info.name, self, r.color)}>{colorCopyName(info.name, self, r.color)}</p>}
                      </td>
                      <td className="p-2"><Input type="number" min="0" step="0.01" value={r.listPrice} onChange={(e) => upd(i, "listPrice", e.target.value)} className="w-28" /></td>
                      <td className="p-2"><Input type="number" min="0" step="1" value={r.stock} onChange={(e) => upd(i, "stock", e.target.value)} className="w-20" /></td>
                      <td className="p-2"><Input value={r.sku} onChange={(e) => upd(i, "sku", e.target.value)} className="w-40" /></td>
                      <td className="p-2"><Input value={r.barcode} onChange={(e) => upd(i, "barcode", e.target.value)} className="w-36" /></td>
                      <td className="p-2">
                        <Button type="button" size="icon" variant="ghost" aria-label="Satırı sil" disabled={rows.length === 1}
                          onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button type="button" size="sm" variant="ghost" disabled={rows.length >= 20} onClick={() => setRows((rs) => [...rs, blank(info)])}><Plus className="size-4" /> Renk ekle</Button>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={busy}>Vazgeç</Button>
              <Button type="button" onClick={save} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Copy className="size-4" />} Kartları aç</Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
