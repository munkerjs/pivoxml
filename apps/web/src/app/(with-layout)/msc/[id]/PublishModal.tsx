"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Plus } from "lucide-react";
import type { PublicationRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { fetchWooTaxonomy, createWooBrand, createWooCategory, publishToChannel, type WooTerm, type WooCategory, type WooTaxClass, type PublishSettings } from "./publishActions";

/** Kategorileri hiyerarşik sıralayıp girinti ile etiketler. */
function catOptions(cats: WooCategory[]): { value: string; label: string }[] {
  const byParent = new Map<number, WooCategory[]>();
  for (const c of cats) { const a = byParent.get(c.parent) ?? []; a.push(c); byParent.set(c.parent, a); }
  const out: { value: string; label: string }[] = [];
  const done = new Set<number>();
  const walk = (parent: number, depth: number) => {
    for (const c of byParent.get(parent) ?? []) {
      out.push({ value: String(c.id), label: `${"   ".repeat(depth)}${depth > 0 ? "└ " : ""}${c.name}` });
      done.add(c.id);
      walk(c.id, depth + 1);
    }
  };
  walk(0, 0);
  for (const c of cats) if (!done.has(c.id)) out.push({ value: String(c.id), label: c.name }); // öksüz üst
  return out;
}

const asLocal = (d: Date | string | null | undefined) => {
  if (!d) return "";
  const dt = new Date(d); if (isNaN(dt.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}T${p(dt.getHours())}:${p(dt.getMinutes())}`;
};
// Woo tax_class değeri: standard → "" ; diğerleri slug.
const taxVal = (slug: string) => (slug === "standard" ? "" : slug);
function defaultTax(vat: string, classes: WooTaxClass[]): string {
  const v = parseFloat(vat) || 0;
  const want = v >= 18 ? "standard" : v >= 8 ? "reduced-rate" : "zero-rate";
  const hit = classes.find((c) => c.slug === want) ?? classes.find((c) => c.slug === "standard");
  return hit ? taxVal(hit.slug) : "";
}

export function PublishModal({ mscId, channelId, mscVat, mscStock, existing, onDone }: {
  mscId: string; channelId: string; mscVat: string; mscStock: number; existing?: PublicationRow; onDone: () => void;
}) {
  const [loading, setLoading] = React.useState(true);
  const [brands, setBrands] = React.useState<WooTerm[]>([]);
  const [categories, setCategories] = React.useState<WooCategory[]>([]);
  const [taxClasses, setTaxClasses] = React.useState<WooTaxClass[]>([]);
  const [tax, setTax] = React.useState(existing?.taxClass ?? "");
  const [brandId, setBrandId] = React.useState(existing?.brandId ? String(existing.brandId) : "");
  const [newBrand, setNewBrand] = React.useState("");
  const [creatingBrand, setCreatingBrand] = React.useState(false);
  const [categoryId, setCategoryId] = React.useState(existing?.categoryId ? String(existing.categoryId) : "");
  const [newCat, setNewCat] = React.useState("");
  const [newCatParent, setNewCatParent] = React.useState("");
  const [creatingCat, setCreatingCat] = React.useState(false);
  const [manualStock, setManualStock] = React.useState(String(existing?.manualStock ?? 0));
  const [featured, setFeatured] = React.useState(existing?.featured ?? false);
  const [saleEnabled, setSaleEnabled] = React.useState(existing?.saleEnabled ?? false);
  const [salePercent, setSalePercent] = React.useState(existing?.salePercent ?? "");
  const [saleFrom, setSaleFrom] = React.useState(asLocal(existing?.saleFrom));
  const [saleTo, setSaleTo] = React.useState(asLocal(existing?.saleTo));
  const [publishing, setPublishing] = React.useState(false);

  React.useEffect(() => {
    fetchWooTaxonomy(channelId).then((r) => {
      setBrands(r.brands); setCategories(r.categories); setTaxClasses(r.taxClasses);
      if (!existing) setTax(defaultTax(mscVat, r.taxClasses));
      if (!r.ok && r.error) toast.error("Taksonomi alınamadı: " + r.error);
      setLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId]);

  const addBrand = async () => {
    const name = newBrand.trim(); if (!name) return;
    setCreatingBrand(true);
    const r = await createWooBrand(channelId, name);
    setCreatingBrand(false);
    if (r.ok && r.brand) { setBrands((b) => [...b, r.brand!]); setBrandId(String(r.brand.id)); setNewBrand(""); toast.success("Marka oluşturuldu"); }
    else toast.error(r.error ?? "Marka oluşturulamadı");
  };

  const addCategory = async () => {
    const name = newCat.trim(); if (!name) return;
    setCreatingCat(true);
    const r = await createWooCategory(channelId, name, newCatParent ? Number(newCatParent) : 0);
    setCreatingCat(false);
    if (r.ok && r.category) { setCategories((c) => [...c, r.category!]); setCategoryId(String(r.category.id)); setNewCat(""); setNewCatParent(""); toast.success("Kategori oluşturuldu"); }
    else toast.error(r.error ?? "Kategori oluşturulamadı");
  };

  const catOpts = catOptions(categories);
  const totalStock = mscStock + (parseInt(manualStock) || 0);

  const publish = async () => {
    setPublishing(true);
    const settings: PublishSettings = {
      taxClass: tax, brandId: brandId ? Number(brandId) : null, brandName: brands.find((b) => String(b.id) === brandId)?.name ?? null,
      categoryId: categoryId ? Number(categoryId) : null, categoryName: categories.find((c) => String(c.id) === categoryId)?.name ?? null,
      manualStock: parseInt(manualStock) || 0, featured, saleEnabled, salePercent: salePercent ?? "",
      saleFrom: saleFrom ? new Date(saleFrom).toISOString() : "", saleTo: saleTo ? new Date(saleTo).toISOString() : "",
    };
    const r = await publishToChannel(mscId, channelId, settings);
    setPublishing(false);
    if (r.ok) { toast.success("Ürün siteye yayınlandı"); onDone(); } else toast.error(r.error ?? "Yayınlanamadı");
  };

  if (loading) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>Vergi Sınıfı (KDV %{parseFloat(mscVat) || 0})</Label>
        <SearchSelect value={tax} onChange={setTax} options={taxClasses.map((t) => ({ value: taxVal(t.slug), label: t.name }))} />
      </div>

      <div className="space-y-1.5 rounded-lg border p-3">
        <Label>Kategori (WooCommerce)</Label>
        <SearchSelect value={categoryId} onChange={setCategoryId} options={catOpts} placeholder="Kategori seçin" />
        <p className="pt-1 text-xs font-medium text-muted-foreground">Yeni kategori ekle</p>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="Kategori adı" className="h-8" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCategory(); } }} />
          <SearchSelect value={newCatParent} onChange={setNewCatParent} options={catOpts} placeholder="Ana kategori (üst yok)" allLabel="Ana kategori (üst yok)" />
          <Button type="button" variant="outline" size="sm" disabled={creatingCat || !newCat.trim()} onClick={addCategory}>{creatingCat ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Ekle</Button>
        </div>
        <p className="text-xs text-muted-foreground">Üst kategori seçmezsen ana kategori olarak eklenir; seçersen onun altına eklenir.</p>
      </div>

      <div className="space-y-1.5 rounded-lg border p-3">
        <Label>Marka (WooCommerce)</Label>
        <SearchSelect value={brandId} onChange={setBrandId} options={brands.map((b) => ({ value: String(b.id), label: b.name }))} placeholder="Marka seçin" />
        <div className="flex items-center gap-2">
          <Input value={newBrand} onChange={(e) => setNewBrand(e.target.value)} placeholder="Yeni marka adı" className="h-8" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addBrand(); } }} />
          <Button type="button" variant="outline" size="sm" disabled={creatingBrand || !newBrand.trim()} onClick={addBrand}>{creatingBrand ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Oluştur</Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Manuel Stok</Label>
          <Input type="number" value={manualStock} onChange={(e) => setManualStock(e.target.value)} />
          <p className="text-xs text-muted-foreground">Siteye giden stok = XML stok ({mscStock}) + manuel ({parseInt(manualStock) || 0}) = <strong>{totalStock}</strong></p>
        </div>
        <div className="flex items-end pb-2"><label className="flex items-center gap-2 text-sm"><Switch checked={featured} onCheckedChange={setFeatured} /> Öne Çıkan Ürün</label></div>
      </div>

      <div className="rounded-lg border p-3">
        <label className="flex items-center gap-2 text-sm font-medium"><Switch checked={saleEnabled} onCheckedChange={setSaleEnabled} /> İndirim uygula</label>
        {saleEnabled && (
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5"><Label>İndirim (%)</Label><Input type="number" step="0.01" value={salePercent ?? ""} onChange={(e) => setSalePercent(e.target.value)} /></div>
            <div className="space-y-1.5"><Label>Başlangıç</Label><Input type="datetime-local" value={saleFrom} onChange={(e) => setSaleFrom(e.target.value)} /></div>
            <div className="space-y-1.5"><Label>Bitiş</Label><Input type="datetime-local" value={saleTo} onChange={(e) => setSaleTo(e.target.value)} /></div>
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" onClick={onDone}>Vazgeç</Button>
        <Button disabled={publishing} onClick={publish}>{publishing ? "Yayınlanıyor…" : existing?.wooProductId ? "Güncelle & Yayınla" : "Siteye Yayınla"}</Button>
      </div>
    </div>
  );
}
