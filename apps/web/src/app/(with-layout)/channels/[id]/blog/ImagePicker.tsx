"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Search, Upload, Sparkles } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchStockImages, uploadImageToWp, uploadLocalImageToWp, generateAiBlogImage, type ImageSource, type StockImage } from "../blogActions";

export interface UploadedImage { mediaId: number; sourceUrl: string; alt: string }
type Tab = "stock" | "upload" | "ai";
const MAX_BYTES = 4_500_000; // serverActions bodySizeLimit 5mb; base64 şişmesine pay bırak.

/** Görsel seçme/üretme modalı: Pexels/Unsplash arama, cihazdan yükleme, Gemini ile üretim. Yükleme içeride yapılır. */
export function ImagePicker({ open, onClose, onUploaded, channelId, postId, defaultQuery = "", referenceImageUrl }: {
  open: boolean; onClose: () => void; onUploaded: (img: UploadedImage) => void;
  channelId: string; postId?: number; defaultQuery?: string; referenceImageUrl?: string;
}) {
  const [tab, setTab] = React.useState<Tab>("stock");
  const [source, setSource] = React.useState<ImageSource>("pexels");
  const [query, setQuery] = React.useState(defaultQuery);
  const [items, setItems] = React.useState<StockImage[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [searched, setSearched] = React.useState(false);
  const [busy, setBusy] = React.useState(false); // yükleme/üretim
  const [aiPrompt, setAiPrompt] = React.useState("");
  const fileRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => { if (open) { setQuery(defaultQuery); setAiPrompt(defaultQuery); } }, [open, defaultQuery]);

  const finish = (r: { ok: boolean; mediaId?: number; sourceUrl?: string; error?: string }, alt: string) => {
    if (r.ok && r.mediaId && r.sourceUrl) { onUploaded({ mediaId: r.mediaId, sourceUrl: r.sourceUrl, alt }); onClose(); }
    else toast.error(r.error ?? "Görsel eklenemedi");
  };

  const runSearch = async (src: ImageSource = source) => {
    if (!query.trim()) { toast.error("Arama terimi girin."); return; }
    setLoading(true); setSearched(true);
    const r = await searchStockImages(src, query.trim());
    setLoading(false);
    if (r.ok) setItems(r.items ?? []); else { setItems([]); toast.error(r.error ?? "Arama başarısız"); }
  };

  const pickStock = async (img: StockImage) => {
    setBusy(true);
    const r = await uploadImageToWp(channelId, img.full, img.alt, postId, img.downloadTrigger);
    setBusy(false);
    finish(r, img.alt);
  };

  const onFile = async (file: File) => {
    if (!file.type.startsWith("image/")) { toast.error("Yalnız görsel dosyaları."); return; }
    if (file.size > MAX_BYTES) { toast.error("Görsel çok büyük (en fazla ~4MB)."); return; }
    setBusy(true);
    const dataUrl: string = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => rej(fr.error); fr.readAsDataURL(file); });
    const alt = file.name.replace(/\.[^.]+$/, "");
    const r = await uploadLocalImageToWp(channelId, dataUrl, alt, postId);
    setBusy(false);
    finish(r, alt);
  };

  const genAi = async () => {
    if (!aiPrompt.trim()) { toast.error("Görsel açıklaması girin."); return; }
    setBusy(true);
    const r = await generateAiBlogImage(channelId, aiPrompt.trim(), postId, referenceImageUrl || undefined);
    setBusy(false);
    finish(r, aiPrompt.trim().slice(0, 80));
  };

  const tabBtn = (t: Tab, icon: React.ReactNode, label: string) => (
    <button type="button" onClick={() => setTab(t)}
      className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm ${tab === t ? "bg-primary text-primary-foreground" : "border hover:bg-muted"}`}>{icon} {label}</button>
  );
  const srcBtn = (s: ImageSource, label: string) => (
    <button type="button" onClick={() => { setSource(s); if (searched) runSearch(s); }}
      className={`rounded-md px-3 py-1.5 text-sm ${source === s ? "bg-secondary text-secondary-foreground" : "border hover:bg-muted"}`}>{label}</button>
  );

  return (
    <Modal open={open} onClose={busy ? () => {} : onClose} title="Görsel Ekle" className="max-w-3xl">
      <div className="relative space-y-3">
        {busy && <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-lg bg-background/70 text-sm"><Loader2 className="size-6 animate-spin text-primary" /> İşleniyor…</div>}

        <div className="flex flex-wrap items-center gap-2">
          {tabBtn("stock", <Search className="size-4" />, "Stok Ara")}
          {tabBtn("upload", <Upload className="size-4" />, "Cihazdan Yükle")}
          {tabBtn("ai", <Sparkles className="size-4" />, "AI ile Üret")}
        </div>

        {tab === "stock" && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">{srcBtn("pexels", "Pexels")}{srcBtn("unsplash", "Unsplash")}</div>
            <form onSubmit={(e) => { e.preventDefault(); runSearch(); }} className="flex items-center gap-2">
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Örn: pencere, silikon, mutfak…" autoFocus />
              <Button type="submit" disabled={loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Ara</Button>
            </form>
            {loading ? <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
              : items.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">{searched ? "Sonuç yok." : "Arama yapın."}</p>
              : (
                <div className="grid max-h-[52vh] grid-cols-2 gap-2 overflow-auto sm:grid-cols-3 md:grid-cols-4">
                  {items.map((img) => (
                    <button key={img.id} type="button" onClick={() => pickStock(img)}
                      className="group relative aspect-square overflow-hidden rounded-md border hover:ring-2 hover:ring-primary">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={img.thumb} alt={img.alt} className="size-full object-cover" loading="lazy" />
                      <span className="absolute inset-x-0 bottom-0 truncate bg-black/50 px-1 py-0.5 text-[10px] text-white opacity-0 group-hover:opacity-100">{img.credit}</span>
                    </button>
                  ))}
                </div>
              )}
            <p className="text-xs text-muted-foreground">Görseller Pexels/Unsplash&apos;ten; seçince WordPress medyasına yüklenir.</p>
          </div>
        )}

        {tab === "upload" && (
          <div className="space-y-3 py-4">
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
            <button type="button" onClick={() => fileRef.current?.click()}
              className="flex w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed py-12 text-sm text-muted-foreground hover:border-primary/50 hover:bg-muted/30">
              <Upload className="size-8" /> Görsel seçmek için tıklayın
              <span className="text-xs">JPG / PNG / WebP · en fazla ~4MB</span>
            </button>
          </div>
        )}

        {tab === "ai" && (
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">Gemini 2.5 Flash ile görsel üret. Ne istediğinizi açıkça tarif edin.</p>
            {referenceImageUrl && (
              <div className="flex items-center gap-3 rounded-lg border bg-muted/30 p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={referenceImageUrl} alt="Referans" className="h-14 w-14 rounded object-cover" />
                <span className="text-xs text-muted-foreground">Ürün görseli <strong>referans</strong> alınacak → daha tutarlı ve konuya uygun görsel.</span>
              </div>
            )}
            <textarea value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} rows={3}
              placeholder="Örn: Kış mevsiminde pencere kenarına silikon uygulayan bir usta, sıcak tonlar, fotogerçekçi"
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none" />
            <Button type="button" onClick={genAi} disabled={busy}><Sparkles className="size-4" /> Görsel Üret</Button>
            <p className="text-xs text-muted-foreground">Gemini anahtarı Araçlar → Entegrasyonlar&apos;dan alınır.{referenceImageUrl ? "" : " (Ürün seçiliyse ilk görseli otomatik referans alınır.)"}</p>
          </div>
        )}
      </div>
    </Modal>
  );
}
