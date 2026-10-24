"use client";
// Ürün keşfi önerileri: rakibin sitemap'inden bulunan ürün URL'leri ↔ senin yayındaki kartların. Tek tuşla (ya da toplu)
// takibe al — takip linki açılır, fiyat hemen çekilir; reddedilen öneri bir daha gelmez.
import React from "react";
import { toast } from "sonner";
import { Bot, Check, ChevronLeft, ChevronRight, ExternalLink, ImageIcon, Images, Loader2, Search, Sparkles, X } from "lucide-react";
import type { ScrapeTargetRow, SuggestionFilters } from "@velocity/db";
import { Modal } from "@/components/ui/Modal";
import { imgUrl } from "@/lib/img";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { confirmDialog } from "@/lib/confirm";
import { Thumb } from "../../msc/competition/Thumb";
import { getSuggestions, acceptSuggestions, rejectSuggestions, getTargets, type SuggestionView } from "./actions";
import { Pill, domainOf } from "./ui";

const PAGE = 50;
const sel = "h-9 rounded-md border border-input bg-transparent px-2 text-sm";
const money = (n: number | null) => (n == null ? "—" : `₺${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

/** Senin fiyatın rakibe göre: + = pahalısın. ±%1 aynı. */
function PriceVerdict({ diffPct }: { diffPct: number | null }) {
  if (diffPct == null) return null;
  if (Math.abs(diffPct) <= 1) return <span className="text-[11px] text-muted-foreground">aynı fiyat</span>;
  return diffPct > 0
    ? <span className="text-[11px] font-medium text-[var(--sev-critical)]">%{Math.round(diffPct)} pahalısın</span>
    : <span className="text-[11px] font-medium text-[var(--sev-success)]">%{Math.round(-diffPct)} ucuzsun</span>;
}

function Confidence({ r }: { r: SuggestionView }) {
  const m = r.verdict !== "accept" ? { t: "İncele", tone: "warning" }
    : r.method === "gtin" ? { t: "Kesin · barkod", tone: "success" }
    : r.method === "model" ? { t: "Güçlü · model kodu", tone: "notice" }
    : { t: "Benzer ad", tone: "neutral" };
  return (
    <span className="flex flex-col items-center gap-0.5">
      <Pill tone={m.tone}>{m.t}</Pill>
      {r.verified && <span className="text-[10px] text-[var(--sev-success)]">sayfadan doğrulandı</span>}
    </span>
  );
}

export function Suggestions({ initialTargetId, onChanged }: { initialTargetId?: string; onChanged?: () => void }) {
  const [targets, setTargets] = React.useState<ScrapeTargetRow[]>([]);
  const [f, setF] = React.useState<SuggestionFilters>({ targetId: initialTargetId });
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(0);
  const [data, setData] = React.useState<Awaited<ReturnType<typeof getSuggestions>> | null>(null);
  const [sel2, setSel] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);
  // Görsel karşılaştırma: sayfadaki sıra; karar verilince liste tazelenir, aynı sıra sıradaki öneriyi gösterir.
  const [cmp, setCmp] = React.useState<number | null>(null);

  React.useEffect(() => { getTargets().then(setTargets).catch(() => {}); }, []);
  React.useEffect(() => { const h = setTimeout(() => { setF((x) => ({ ...x, search: search.trim() || undefined })); setPage(0); }, 300); return () => clearTimeout(h); }, [search]);
  const load = React.useCallback(async () => { setData(await getSuggestions({ pageIndex: page, pageSize: PAGE }, f).catch(() => null)); setSel(new Set()); }, [page, f]);
  React.useEffect(() => { load(); }, [load]);

  const rows = data?.rows ?? [];
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE));
  const strongTotal = (data?.counts ?? []).filter((c) => !f.targetId || c.targetId === f.targetId).reduce((s, c) => s + c.strong, 0);
  const allOn = rows.length > 0 && rows.every((r) => sel2.has(r.id));
  const cmpRow = cmp != null ? rows[cmp] ?? null : null;
  React.useEffect(() => { if (cmp != null && data && !rows[cmp]) setCmp(rows.length ? rows.length - 1 : null); }, [cmp, data, rows]);
  React.useEffect(() => {
    const next = cmp != null ? rows[cmp + 1] : null;
    for (const src of [next?.mscImage, next?.pageImage]) { const u = imgUrl(src, 800); if (u) new Image().src = u; }
  }, [cmp, rows]);

  const accept = async (input: Parameters<typeof acceptSuggestions>[0], label: string) => {
    setBusy(true);
    const r = await acceptSuggestions(input);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "Takibe alınamadı."); return; }
    toast.success(`${r.accepted} ürün takibe alındı${label} — fiyatlar birkaç dakika içinde çekilir.`);
    if (r.error) toast.warning(r.error);
    await load(); onChanged?.();
  };
  const reject = async (ids: string[]) => {
    setBusy(true); const r = await rejectSuggestions(ids); setBusy(false);
    if (r.ok) { toast.success(`${r.count} öneri reddedildi — bir daha önerilmez.`); await load(); }
  };
  const acceptAllStrong = async () => {
    if (!(await confirmDialog({ title: "Güçlü önerileri takibe al", text: `${strongTotal} güçlü öneri (barkod / model kodu eşleşmesi) takibe alınacak. Paket limitiniz dolarsa kalanlar öneri olarak bekler.`, confirmText: "Takibe al" }))) return;
    accept({ filter: { ...f, confidence: "strong" } }, "");
  };

  return (
    <div className="space-y-3">
      <p className="max-w-4xl text-sm text-muted-foreground">
        Rakibin sitemap'indeki ürün sayfaları, yayındaki kartlarınla model kodu, barkod ve adla eşleştirildi; adaylar rakip sayfasındaki ürün verisiyle (JSON-LD) doğrulandı.
        Doğru olanları <strong>takibe al</strong> — fiyat takibi ve otomatik fiyatlama hemen başlar. <Bot className="inline size-3.5" /> = rakibin llms.txt'inde AI'a öne çıkardığı ürün.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input className="h-9 pl-8" placeholder="Ürün, SKU, barkod, URL…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className={sel} value={f.targetId ?? ""} onChange={(e) => { setF((x) => ({ ...x, targetId: e.target.value || undefined })); setPage(0); }}>
          <option value="">Tüm rakipler</option>
          {targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select className={sel} value={f.confidence ?? ""} onChange={(e) => { setF((x) => ({ ...x, confidence: (e.target.value || undefined) as SuggestionFilters["confidence"] })); setPage(0); }}>
          <option value="">Tüm güvenler</option><option value="strong">Güçlü (barkod / model / doğrulanmış)</option><option value="review">İncelenecek</option>
        </select>
        <label className="flex items-center gap-2 text-sm"><Switch checked={!!f.onlyAi} onCheckedChange={(v) => { setF((x) => ({ ...x, onlyAi: v || undefined })); setPage(0); }} /> AI öncelikli</label>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={busy || !sel2.size} onClick={() => accept({ ids: [...sel2] }, "")}><Check className="size-4" /> Seçilenleri takibe al ({sel2.size})</Button>
          <Button size="sm" variant="outline" className="text-destructive" disabled={busy || !sel2.size} onClick={() => reject([...sel2])}><X className="size-4" /> Reddet</Button>
          <Button size="sm" disabled={busy || !strongTotal} onClick={acceptAllStrong}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Güçlülerin hepsini takibe al ({strongTotal})</Button>
        </div>
      </div>

      {!data ? <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
        : rows.length === 0 ? <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">Bekleyen öneri yok. Rakip Siteler'de bir sitenin “Ürünleri bul” butonuyla keşfi başlatın.</div>
        : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[1000px] text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="w-8 px-2 py-2"><input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(rows.map((r) => r.id)))} aria-label="Sayfadakileri seç" /></th>
                  <th className="px-2 py-2">Senin ürünün</th><th className="w-32 px-1 py-2 text-center">Güven</th><th className="px-2 py-2">Rakipteki ürün</th>
                  <th className="w-28 px-2 py-2 text-right">Senin fiyatın</th><th className="w-24 px-2 py-2 text-right">Rakip fiyatı</th><th className="w-48 px-2 py-2">Neden</th><th className="w-32 px-2 py-2 text-right">Karar</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => {
                  const on = sel2.has(r.id);
                  return (
                    <tr key={r.id} className={on ? "bg-primary/5" : "hover:bg-muted/30"}>
                      <td className="px-2 py-1.5"><input type="checkbox" checked={on} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} aria-label="Seç" /></td>
                      <td className="max-w-[320px] px-2 py-1.5">
                        <div className="flex items-center gap-2">
                          <Thumb src={r.mscImage} title={r.mscName} className="size-10" />
                          <div className="min-w-0 text-xs leading-tight">
                            <div className="font-semibold text-muted-foreground">{r.mscSupplier ?? "Manuel"}</div>
                            <div className="line-clamp-2 text-[13px] font-medium" title={r.mscName}>{r.mscName}</div>
                            <div className="truncate text-muted-foreground">{[r.mscSku && `SKU ${r.mscSku}`, r.mscBarcode && `Barkod ${r.mscBarcode}`].filter(Boolean).join(" · ")}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-1 py-1.5"><Confidence r={r} /></td>
                      <td className="max-w-[340px] px-2 py-1.5">
                        <div className="flex items-center gap-2">
                          <Thumb src={r.pageImage} title={r.pageName ?? r.urlTitle ?? ""} className="size-10" />
                          <div className="min-w-0 text-xs leading-tight">
                            <div className="flex items-center gap-1 text-[13px] font-medium">
                              {r.aiPriority && <span title="Rakibin llms.txt'inde — AI'a öne çıkarıyor"><Bot className="size-3.5 shrink-0 text-[var(--progress)]" /></span>}
                              <span className="line-clamp-2" title={r.pageName ?? r.urlTitle ?? ""}>{r.pageName ?? r.urlTitle ?? r.url}</span>
                            </div>
                            <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 truncate text-[var(--link)] hover:underline">{r.targetName} · {domainOf(r.url)}{(() => { try { return new URL(r.url).pathname; } catch { return ""; } })().slice(0, 40)} <ExternalLink className="size-3 shrink-0" /></a>
                            {r.pageGtin && <div className="text-muted-foreground">Barkod {r.pageGtin}</div>}
                          </div>
                        </div>
                      </td>
                      <td className="px-2 py-1.5 text-right text-xs tabular-nums">
                        <div className="font-semibold">{money(r.ourPrice)}</div>
                        <PriceVerdict diffPct={r.diffPct} />
                      </td>
                      <td className="px-2 py-1.5 text-right text-xs tabular-nums">
                        <div className="font-semibold">{money(r.compPrice ?? r.pagePrice)}</div>
                        {r.pageInStock != null && <div className={r.pageInStock ? "text-[var(--sev-success)]" : "text-destructive"}>{r.pageInStock ? "stokta" : "stokta yok"}</div>}
                      </td>
                      <td className="px-2 py-1.5 text-[11px] text-muted-foreground">{r.reasons.join(" · ")}{r.lastmod ? <div>güncellendi {new Date(r.lastmod).toLocaleDateString("tr-TR")}</div> : null}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right">
                        <Button size="icon" variant="outline" className="size-8" onClick={() => setCmp(rows.indexOf(r))} title="Görsel karşılaştır"><Images className="size-4" /></Button>{" "}
                        <Button size="icon" variant="outline" className="size-8 text-emerald-700" disabled={busy} onClick={() => accept({ ids: [r.id] }, "")} title="Takibe al"><Check className="size-4" /></Button>{" "}
                        <Button size="icon" variant="outline" className="size-8 text-destructive" disabled={busy} onClick={() => reject([r.id])} title="Yanlış eşleşme — reddet"><X className="size-4" /></Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

      {cmpRow && (
        <CompareModal r={cmpRow} index={cmp!} count={rows.length} busy={busy} onClose={() => setCmp(null)}
          onMove={(d) => setCmp((i) => Math.min(Math.max((i ?? 0) + d, 0), rows.length - 1))}
          onAccept={() => accept({ ids: [cmpRow.id] }, "")} onReject={() => reject([cmpRow.id])} />
      )}

      {data && data.total > PAGE && (
        <div className="flex items-center justify-end gap-1 text-sm">
          <Button variant="outline" size="icon" className="size-8" disabled={page === 0} onClick={() => setPage((x) => x - 1)} aria-label="Önceki"><ChevronLeft className="size-4" /></Button>
          <span className="px-2 tabular-nums">{page + 1} / {pages} · {data.total.toLocaleString("tr-TR")} öneri</span>
          <Button variant="outline" size="icon" className="size-8" disabled={page + 1 >= pages} onClick={() => setPage((x) => x + 1)} aria-label="Sonraki"><ChevronRight className="size-4" /></Button>
        </div>
      )}
    </div>
  );
}

/** Senin ürünün ↔ rakipteki ürün görseli ekran ortasında yan yana (1:1); altında Takibe al / Reddet.
 *  Kısayol: A = takibe al, F = reddet, ←/→ gezin. Karar verilince sıradaki öneri açılır. */
function CompareModal({ r, index, count, busy, onAccept, onReject, onMove, onClose }: {
  r: SuggestionView; index: number; count: number; busy: boolean;
  onAccept: () => void; onReject: () => void; onMove: (d: number) => void; onClose: () => void;
}) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") onMove(-1);
      else if (e.key === "ArrowRight") onMove(1);
      else if (!busy && (e.key === "a" || e.key === "A")) onAccept();
      else if (!busy && (e.key === "f" || e.key === "F")) onReject();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onAccept, onReject, onMove, onClose]);

  const Box = ({ img, who, name, sub, price, children }: { img: string | null; who: React.ReactNode; name: string; sub: React.ReactNode; price: number | null; children?: React.ReactNode }) => (
    <div className="min-w-0 space-y-2">
      <div className="relative aspect-square w-full overflow-hidden rounded-lg border bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {img ? <img src={imgUrl(img, 800) ?? img} alt="" className="absolute inset-0 h-full w-full object-contain p-2" />
          : <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-xs text-muted-foreground"><ImageIcon className="size-8" /> Görsel yok</span>}
      </div>
      <div className="text-sm">
        <div className="font-semibold">{who}</div>
        <div className="line-clamp-2 leading-snug" title={name}>{name}</div>
        <div className="truncate text-xs text-muted-foreground">{sub}</div>
        <div className="flex items-center gap-2 text-sm tabular-nums"><strong>{money(price)}</strong>{children}</div>
      </div>
    </div>
  );

  return (
    <Modal open onClose={onClose} title={`Görsel karşılaştır · ${index + 1} / ${count}`} className="w-[96vw] max-w-[920px]">
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Box img={r.mscImage} who={<>Senin ürünün <span className="font-normal text-muted-foreground">· {r.mscSupplier ?? "Manuel"}</span></>} name={r.mscName} price={r.ourPrice}
            sub={[r.mscSku && `SKU ${r.mscSku}`, r.mscBarcode && `Barkod ${r.mscBarcode}`].filter(Boolean).join(" · ") || "SKU/barkod yok"}>
            <PriceVerdict diffPct={r.diffPct} />
          </Box>
          <Box img={r.pageImage} price={r.compPrice ?? r.pagePrice} name={r.pageName ?? r.urlTitle ?? r.url}
            who={<span className="flex items-center gap-1">{r.aiPriority && <Bot className="size-4 text-[var(--progress)]" />}{r.targetName}</span>}
            sub={<a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[var(--link)] hover:underline">{domainOf(r.url)} · sayfayı aç <ExternalLink className="size-3" /></a>}>
            {r.pageInStock != null && <span className={`text-xs ${r.pageInStock ? "text-[var(--sev-success)]" : "text-destructive"}`}>{r.pageInStock ? "stokta" : "stokta yok"}</span>}
          </Box>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 text-center text-xs text-muted-foreground"><Confidence r={r} /> {r.reasons.join(" · ")}</div>
        <div className="flex items-center justify-between gap-2 border-t pt-3">
          <Button variant="ghost" size="icon" className="size-9" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Önceki öneri"><ChevronLeft className="size-5" /></Button>
          <div className="flex gap-2">
            <Button size="lg" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy} onClick={onAccept}><Check className="size-5" /> Takibe al <kbd className="ml-1 rounded bg-white/20 px-1 text-[10px]">A</kbd></Button>
            <Button size="lg" variant="destructive" disabled={busy} onClick={onReject}><X className="size-5" /> Reddet <kbd className="ml-1 rounded bg-white/20 px-1 text-[10px]">F</kbd></Button>
          </div>
          <Button variant="ghost" size="icon" className="size-9" disabled={index + 1 >= count} onClick={() => onMove(1)} aria-label="Sonraki öneri"><ChevronRight className="size-5" /></Button>
        </div>
      </div>
    </Modal>
  );
}
