"use client";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronsUpDown, Search, Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SelectOption { value: string; label: string; /** Arama METNİ (verilmezse label). Ör. hiyerarşik kategori etiketinde yalnız YAPRAK adıyla eşleşmek için. */ search?: string }

// Türkçe-duyarsız + aksan-duyarsız normalizasyon: "yag" / "yağ" / "YAĞ" hepsi "Yağ"ı bulur (ğ→g, ş→s, İ→i…).
// NOT: birleşik-aksan aralığı GÖRÜNMEZ karakterle değil AÇIK \u kaçışıyla — kaynak bozulmasına/eski
// motorlara karşı; davranış birebir aynı (Next-SWC prod minify ile doğrulandı).
const norm = (s: string) => s.toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Aranabilir tekli seçim (select2 benzeri). Açılır liste body'ye portal + fixed konumlanır —
 *  modal/popup içinde ne yüksekliği iter ne de overflow tarafından kırpılır. */
export function SearchSelect({ value, onChange, options, placeholder = "Hepsi", allLabel = "Hepsi", allowCustom = false }: {
  value: string;
  onChange: (v: string) => void;
  options: SelectOption[];
  placeholder?: string;
  allLabel?: string;
  /** true ise: listede olmayan bir değer aranınca "…olarak kullan" ile serbest metin seçilebilir. */
  allowCustom?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number } | null>(null);
  const selected = options.find((o) => o.value === value);
  // allowCustom: seçili değer listede yoksa ham değeri göster (placeholder'a düşme).
  const displayLabel = selected ? selected.label : (allowCustom && value ? value : placeholder);
  const hasValue = !!selected || (allowCustom && !!value);
  const nq = norm(q);
  // Normalize edilmiş arama metnini options DEĞİŞİNCE bir kez hesapla (her tuş vuruşunda binlerce
  // normalize DEĞİL) → 2000+ kategorili açılır menüde arama anlık kalır, donma olmaz.
  const normed = useMemo(() => options.map((o) => ({ o, n: norm(o.search ?? o.label) })), [options]);
  const filtered = q ? normed.filter((x) => x.n.includes(nq)).map((x) => x.o) : options;
  // Çok uzun listelerde (ör. binlerce WooCommerce kategorisi) tümünü render etmek açılışı kilitler.
  // Arama TÜM sette çalışır; yalnızca gösterim ilk N ile sınırlanır (daraltınca hepsi bulunur).
  const RENDER_CAP = 300;
  const shown = filtered.slice(0, RENDER_CAP);
  const moreCount = filtered.length - shown.length;
  const qTrim = q.trim();
  const showCustom = allowCustom && qTrim !== "" && !options.some((o) => o.label.toLowerCase() === qTrim.toLowerCase() || o.value.toLowerCase() === qTrim.toLowerCase());
  const pick = (v: string) => { onChange(v); setOpen(false); setQ(""); };

  const place = () => {
    const b = btnRef.current?.getBoundingClientRect();
    if (!b) return;
    const spaceBelow = window.innerHeight - b.bottom;
    const openUp = spaceBelow < 300 && b.top > spaceBelow;
    setPos(openUp
      ? { left: b.left, width: b.width, bottom: window.innerHeight - b.top + 4 }
      : { left: b.left, width: b.width, top: b.bottom + 4 });
  };

  useLayoutEffect(() => { if (open) place(); }, [open]);
  // Arama METNİ değişince listeyi BAŞA SAR: filtre daralınca kaydırılmış (scrollTop>0) liste, kısalan
  // içeriğin altına kayıp "boş/bulmuyor" görünüyordu (özellikle binlerce kategoride önce kaydırıp sonra
  // yazınca; paste'te scrollTop=0 olduğu için çalışıyordu). Her tuşta en üstteki eşleşmeler görünür.
  useLayoutEffect(() => { if (listRef.current) listRef.current.scrollTop = 0; }, [q]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!btnRef.current?.contains(t) && !popRef.current?.contains(t)) { setOpen(false); setQ(""); }
    };
    // Liste kendi içinde kaydırılınca (popRef) dokunma; dış/sayfa kaydırmasında KAPATMA yerine
    // yeniden konumla (alanı takip etsin) — böylece modal içinde kaydırınca dropdown kaybolmaz.
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && popRef.current?.contains(e.target)) return;
      place();
    };
    // Resize'da KAPATMA (mobilde klavye açılınca resize tetiklenir → liste hemen kapanırdı) — sadece yeniden konumla.
    const onResize = () => { place(); };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  // Masaüstünde (fare varken) arama kutusuna otomatik odaklan; dokunmatikte odaklama → sanal klavye açılmasın.
  const finePointer = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: fine)").matches;

  return (
    <>
      <button ref={btnRef} type="button" onClick={() => setOpen((o) => !o)}
        className="flex h-9 w-full items-center justify-between rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
        <span className={cn("truncate", !hasValue && "text-muted-foreground")}>{displayLabel}</span>
        <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
      </button>
      {open && pos && typeof document !== "undefined" && createPortal(
        <div ref={popRef} style={{ position: "fixed", left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, zIndex: 1000 }}
          className="rounded-md border bg-popover shadow-md">
          <div className="flex items-center gap-1.5 border-b px-2 py-1.5">
            <Search className="size-3.5 text-muted-foreground" />
            <input autoFocus={finePointer} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ara…" className="w-full bg-transparent text-sm outline-none" />
          </div>
          <div ref={listRef} className="max-h-56 overflow-auto overscroll-contain p-1">
            <button type="button" onClick={() => pick("")}
              className="block w-full rounded px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-accent">{allLabel}</button>
            {shown.map((o) => {
              // Hiyerarşik etiket ("Kök › Ara › Yaprak") sondan truncate olunca EŞLEŞEN yaprak gizlenir →
              // kullanıcı yalnız kökü görüp "alakasız kategori" sanır. Yaprağı belirgin, üst yolu soluk göster.
              const parts = o.label.split(" › ");
              const leaf = parts[parts.length - 1] || o.label;
              const trail = parts.length > 1 ? parts.slice(0, -1).join(" › ") : "";
              return (
                <button key={o.value} type="button" onClick={() => pick(o.value)} title={o.label}
                  className={cn("flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent", o.value === value && "bg-accent")}>
                  <span className="min-w-0 flex-1">
                    {trail && <span className="block truncate text-xs text-muted-foreground">{trail}</span>}
                    <span className="block truncate">{leaf}</span>
                  </span>
                  {o.value === value && <Check className="size-3.5 shrink-0" />}
                </button>
              );
            })}
            {moreCount > 0 && <p className="px-2 py-1.5 text-xs text-muted-foreground">…ve {moreCount.toLocaleString("tr-TR")} sonuç daha. Aramayı daraltın.</p>}
            {showCustom && (
              <button type="button" onClick={() => pick(qTrim)}
                className="block w-full rounded px-2 py-1.5 text-left text-sm text-primary hover:bg-accent">
                &quot;{qTrim}&quot; olarak kullan
              </button>
            )}
            {filtered.length === 0 && !showCustom && <p className="px-2 py-2 text-sm text-muted-foreground">Sonuç yok</p>}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
