"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Search } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchStockImages, type ImageSource, type StockImage } from "../blogActions";

/** Pexels/Unsplash görsel arama modalı. Seçilen görseli onSelect ile döndürür (yükleme çağıran tarafta). */
export function ImagePicker({ open, onClose, onSelect, defaultQuery = "" }: {
  open: boolean; onClose: () => void; onSelect: (img: StockImage) => void; defaultQuery?: string;
}) {
  const [source, setSource] = React.useState<ImageSource>("pexels");
  const [query, setQuery] = React.useState(defaultQuery);
  const [items, setItems] = React.useState<StockImage[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [searched, setSearched] = React.useState(false);

  React.useEffect(() => { if (open) setQuery(defaultQuery); }, [open, defaultQuery]);

  const run = async (src: ImageSource = source) => {
    if (!query.trim()) { toast.error("Arama terimi girin."); return; }
    setLoading(true); setSearched(true);
    const r = await searchStockImages(src, query.trim());
    setLoading(false);
    if (r.ok) setItems(r.items ?? []); else { setItems([]); toast.error(r.error ?? "Arama başarısız"); }
  };

  const srcBtn = (s: ImageSource, label: string) => (
    <button type="button" onClick={() => { setSource(s); if (searched) run(s); }}
      className={`rounded-md px-3 py-1.5 text-sm ${source === s ? "bg-primary text-primary-foreground" : "border hover:bg-muted"}`}>{label}</button>
  );

  return (
    <Modal open={open} onClose={onClose} title="Görsel Seç" className="max-w-3xl">
      <div className="space-y-3">
        <div className="flex items-center gap-2">{srcBtn("pexels", "Pexels")}{srcBtn("unsplash", "Unsplash")}</div>
        <form onSubmit={(e) => { e.preventDefault(); run(); }} className="flex items-center gap-2">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Örn: pencere, silikon, mutfak…" autoFocus />
          <Button type="submit" disabled={loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Ara</Button>
        </form>

        {loading ? <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
          : items.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">{searched ? "Sonuç yok." : "Arama yapın."}</p>
          : (
            <div className="grid max-h-[52vh] grid-cols-2 gap-2 overflow-auto sm:grid-cols-3 md:grid-cols-4">
              {items.map((img) => (
                <button key={img.id} type="button" onClick={() => { onSelect(img); onClose(); }}
                  className="group relative aspect-square overflow-hidden rounded-md border hover:ring-2 hover:ring-primary">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.thumb} alt={img.alt} className="size-full object-cover" loading="lazy" />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-black/50 px-1 py-0.5 text-[10px] text-white opacity-0 group-hover:opacity-100">{img.credit}</span>
                </button>
              ))}
            </div>
          )}
        <p className="text-xs text-muted-foreground">Görseller Pexels/Unsplash'ten; seçince WordPress medya kütüphanesine yüklenir.</p>
      </div>
    </Modal>
  );
}
