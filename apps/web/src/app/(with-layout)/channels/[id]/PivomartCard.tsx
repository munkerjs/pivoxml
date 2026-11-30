"use client";
// Site > Tasarım > Pivomart: tema durumu (kurulu/aktif/sürüm), uzaktan kur/güncelle/etkinleştir, önbellek ve ayarlar.
// Ayar formu TEMANIN şemasından üretilir (eklenti /pivomart) — tema yeni ayar ekledikçe panel kendiliğinden gösterir.
// Yalnız değiştirilen alanlar gönderilir; doğrulama sitede temanın kendi kurallarıyla yapılır.
import React from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowDown, ArrowRightLeft, ArrowUp, Search, X, CheckCircle2, History, Puzzle, DownloadCloud, Eraser, Loader2, Plus, Power, RefreshCw, Save, Store, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { RichEditor } from "@/components/ui/RichEditor";
import { confirmDialog } from "@/lib/confirm";
import { PivomartMigrateModal } from "./PivomartMigrate";
import { PivomartPluginsModal } from "./PivomartPlugins";
import { dropPivomartSnapshot, flushPivomartCache, getPivomartProducts, getPivomartState, installPivomart, searchPivomartProducts, restorePivomart, savePivomartSettings, type PivomartField, type PivomartState } from "./pivomartActions";

const cmpVer = (a?: string | null, b?: string | null) => {
  const pa = String(a ?? "0").split(".").map(Number), pb = String(b ?? "0").split(".").map(Number);
  for (let i = 0; i < 3; i++) { const d = (pa[i] ?? 0) - (pb[i] ?? 0); if (d) return d < 0 ? -1 : 1; }
  return 0;
};
const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
type Link = { url: string; label: string; new_tab: boolean };
const asLink = (v: unknown): Link => {
  const o = (v && typeof v === "object" ? v : {}) as Partial<Link>;
  return { url: String(o.url ?? ""), label: String(o.label ?? ""), new_tab: !!o.new_tab };
};

function LinkInput({ value, onChange }: { value: unknown; onChange: (v: Link) => void }) {
  const l = asLink(value);
  return (
    <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
      <Input placeholder="/kampanyalar/ ya da https://…" value={l.url} onChange={(e) => onChange({ ...l, url: e.target.value })} />
      <Input placeholder="Yazı" value={l.label} onChange={(e) => onChange({ ...l, label: e.target.value })} />
      <label className="flex items-center gap-2 whitespace-nowrap text-xs"><Switch checked={l.new_tab} onCheckedChange={(c) => onChange({ ...l, new_tab: c })} /> Yeni sekme</label>
    </div>
  );
}

function RepeaterInput({ field, value, onChange }: { field: PivomartField & { fields?: { key: string; type: string; label: string; options?: string[]; default?: unknown }[]; max?: number }; value: unknown; onChange: (v: Record<string, unknown>[]) => void }) {
  const rows = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
  const sub = field.fields ?? [];
  const max = field.max ?? 20;
  const set = (i: number, k: string, v: unknown) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap items-start gap-2 rounded-md border p-2">
          {sub.map((sf) => (
            <div key={sf.key} className="min-w-[140px] flex-1">
              <div className="mb-1 text-[11px] text-muted-foreground">{sf.label}</div>
              {sf.type === "select" && sf.options ? (
                <select className={sel} value={String(r[sf.key] ?? sf.default ?? "")} onChange={(e) => set(i, sf.key, e.target.value)}>
                  {sf.options.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : sf.type === "link" ? (
                <LinkInput value={r[sf.key]} onChange={(v) => set(i, sf.key, v)} />
              ) : (
                <Input value={String(r[sf.key] ?? "")} onChange={(e) => set(i, sf.key, e.target.value)} />
              )}
            </div>
          ))}
          <Button type="button" variant="ghost" size="icon" className="mt-5 size-8" title="Satırı sil" onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" disabled={rows.length >= max}
        onClick={() => onChange([...rows, Object.fromEntries(sub.map((sf) => [sf.key, sf.default ?? (sf.type === "link" ? { url: "", label: "", new_tab: false } : "")]))])}>
        <Plus className="size-4" /> Satır ekle
      </Button>
    </div>
  );
}

// Sıralama alanı (tema ≥0.2.32, ör. "Ürün özeti sırası"): tüm seçenekler listelenir, oklarla taşınır. Boş değer = temanın
// varsayılan sırası. Kayıtlı listede olmayan seçenek varsayılan sıradaki komşusunun arkasında gösterilir (sitede de orada).
function orderFull(keys: string[], v: unknown): string[] {
  const out = (Array.isArray(v) ? v : []).filter((k, i, a): k is string => typeof k === "string" && keys.includes(k) && a.indexOf(k) === i);
  keys.forEach((k, i) => {
    if (out.includes(k)) return;
    let at = 0;
    for (let j = i - 1; j >= 0; j--) { const p = out.indexOf(keys[j]); if (p > -1) { at = p + 1; break; } }
    out.splice(at, 0, k);
  });
  return out;
}

/** Sıralama alanının göster/gizle eşi (tema ≥0.2.36): `X_order` ↔ `X_hidden` (tür "checks", seçenekleri = gizlenebilir
 *  bileşenler). Eklenti şemada ek anahtar taşımadığı için eşleşme yol adından kurulur. */
const hiddenPathFor = (orderPath: string) => (orderPath.endsWith("_order") ? orderPath.slice(0, -"_order".length) + "_hidden" : "");

type HideCtl = { field: PivomartField; value: unknown; onChange: (v: string[]) => void };

function OrderInput({ field, value, onChange, hide }: { field: PivomartField; value: unknown; onChange: (v: string[]) => void; hide?: HideCtl }) {
  const opts = field.options ?? [];
  const keys = opts.map((o) => o.value);
  const label = Object.fromEntries(opts.map((o) => [o.value, o.label]));
  const isDefault = !(Array.isArray(value) && value.length);
  const rows = orderFull(keys, value);
  const move = (i: number, d: -1 | 1) => {
    const next = rows.slice();
    next.splice(i + d, 0, next.splice(i, 1)[0]);
    onChange(next);
  };
  // Gizlenebilir anahtarlar + etiketleri ("Ad — ayrıca «…» ayarı açık olmalı": not kısmı satırın altında).
  const hideOpts = hide?.field.options ?? [];
  const hideLabel = Object.fromEntries(hideOpts.map((o) => [o.value, o.label]));
  const hidden = (Array.isArray(hide?.value) ? (hide!.value as unknown[]) : []).filter((k): k is string => typeof k === "string" && k in hideLabel);
  const note = (k: string) => {
    const h = hideLabel[k] ?? "", l = label[k] ?? "";
    return l && h.startsWith(l) ? h.slice(l.length).replace(/^\s*—\s*/, "") : "";
  };
  const setHidden = (k: string, off: boolean) => {
    const next = new Set(hidden.filter((x) => x !== k));
    if (off) next.add(k);
    hide?.onChange(hideOpts.map((o) => o.value).filter((x) => next.has(x))); // seçenek sırasıyla (aynı küme = aynı değer)
  };
  return (
    <div className="space-y-2">
      <ol className="space-y-1">
        {rows.map((k, i) => {
          const off = hidden.includes(k), n = hide ? note(k) : "";
          return (
            <li key={k} className={`flex items-center gap-2 rounded-md border px-2 py-1 text-sm ${off ? "bg-muted/50" : ""}`}>
              <span className="w-6 text-xs text-muted-foreground">{i + 1}.</span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate ${off ? "text-muted-foreground line-through" : ""}`}>{label[k] ?? k}</span>
                {n && <span className="block text-xs text-muted-foreground">{n}</span>}
              </span>
              {hide && (k in hideLabel ? (
                <label className="flex w-24 shrink-0 items-center gap-1.5 text-xs text-muted-foreground" title="Kapalıyken bu bileşen ürün sayfasında basılmaz">
                  <Switch checked={!off} onCheckedChange={(c) => setHidden(k, !c)} aria-label={`${label[k] ?? k}: ürün sayfasında göster`} />
                  {off ? "Gizli" : "Göster"}
                </label>
              ) : (
                <span className="w-24 shrink-0 text-xs text-muted-foreground" title="Google Merchant: ürün adı, fiyat ve satın alma yolu sayfada olmalı">Her zaman görünür</span>
              ))}
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2" disabled={i === 0} aria-label={`${label[k] ?? k}: yukarı taşı`} onClick={() => move(i, -1)}>↑</Button>
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2" disabled={i === rows.length - 1} aria-label={`${label[k] ?? k}: aşağı taşı`} onClick={() => move(i, 1)}>↓</Button>
            </li>
          );
        })}
      </ol>
      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" size="sm" disabled={isDefault} onClick={() => onChange([])}>Varsayılan sıra</Button>
        <span className="text-xs text-muted-foreground">
          {isDefault ? "Varsayılan sıra kullanılıyor." : "Özel sıra."}{hidden.length ? ` ${hidden.length} bileşen gizli.` : ""}
        </span>
      </div>
    </div>
  );
}

type Pick = { wooId: number; name: string; sku: string | null; image: string | null; stock: number | null };
const asIds = (v: unknown): number[] => {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
  return [...new Set(raw.map((x) => Number(String(x).trim())).filter((n) => Number.isInteger(n) && n > 0))];
};

/** Ürün listesi ("products"): sitede yayındaki PivoXML kartlarından seçilir, sıralanır; değer = Woo ürün kimlikleri. */
function ProductsInput({ field, value, channelId, onChange }: { field: PivomartField; value: unknown; channelId: string; onChange: (v: number[]) => void }) {
  const ids = asIds(value);
  const max = field.max ?? 24;
  const [info, setInfo] = React.useState<Record<number, Pick>>({});
  const [q, setQ] = React.useState("");
  const [hits, setHits] = React.useState<Pick[]>([]);
  const [searching, setSearching] = React.useState(false);
  const key = ids.join(",");
  React.useEffect(() => {
    const need = key ? key.split(",").map(Number).filter((i) => !info[i]) : [];
    if (!need.length) return;
    let live = true;
    void getPivomartProducts(channelId, need).then((rows) => { if (live) setInfo((m) => ({ ...m, ...Object.fromEntries(rows.map((r) => [r.wooId, r])) })); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId, key]);
  React.useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setHits([]); return; }
    let live = true;
    setSearching(true);
    const t = setTimeout(() => {
      void searchPivomartProducts(channelId, term).then((rows) => { if (live) { setHits(rows); setSearching(false); } });
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [channelId, q]);
  const move = (i: number, d: number) => { const n = [...ids]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  const add = (p: Pick) => { setInfo((m) => ({ ...m, [p.wooId]: p })); if (!ids.includes(p.wooId) && ids.length < max) onChange([...ids, p.wooId]); };
  return (
    <div className="space-y-2">
      {ids.length > 0 ? (
        <ol className="divide-y rounded-md border">
          {ids.map((id, i) => {
            const p = info[id];
            return (
              <li key={id} className="flex items-center gap-2 px-2 py-1.5 text-sm">
                <span className="w-5 text-right text-xs text-muted-foreground">{i + 1}</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p?.image ? <img src={p.image} alt="" className="size-8 rounded border bg-white object-contain" /> : <span className="size-8 rounded border bg-muted" />}
                <span className="min-w-0 flex-1 truncate">{p ? p.name : `Site ürünü #${id}`}
                  <span className="ml-1 text-xs text-muted-foreground">{p ? (p.sku ? `· ${p.sku}` : "") : "· panelde karşılığı yok"}{p && p.stock !== null && p.stock <= 0 ? " · stokta yok (gösterilmez)" : ""}</span>
                </span>
                <Button type="button" size="icon" variant="ghost" className="size-7" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Yukarı"><ArrowUp className="size-3.5" /></Button>
                <Button type="button" size="icon" variant="ghost" className="size-7" disabled={i === ids.length - 1} onClick={() => move(i, 1)} aria-label="Aşağı"><ArrowDown className="size-3.5" /></Button>
                <Button type="button" size="icon" variant="ghost" className="size-7" onClick={() => onChange(ids.filter((x) => x !== id))} aria-label="Çıkar"><X className="size-3.5" /></Button>
              </li>
            );
          })}
        </ol>
      ) : <p className="text-xs text-muted-foreground">Seçili ürün yok — öneriler tamamen otomatik.</p>}
      {ids.length < max ? (
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Bu sitede yayındaki ürünlerde ara (ad, SKU, barkod)…" value={q} onChange={(e) => setQ(e.target.value)} />
          {q.trim().length >= 2 && (
            <div className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border bg-popover shadow-md">
              {searching && !hits.length ? <p className="px-3 py-2 text-xs text-muted-foreground">Aranıyor…</p>
                : !hits.length ? <p className="px-3 py-2 text-xs text-muted-foreground">Bu sitede yayında eşleşen ürün yok.</p>
                : hits.map((h) => (
                  <button key={h.wooId} type="button" disabled={ids.includes(h.wooId)} onClick={() => { add(h); setQ(""); }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {h.image ? <img src={h.image} alt="" className="size-7 rounded border bg-white object-contain" /> : <span className="size-7 rounded border bg-muted" />}
                    <span className="min-w-0 flex-1 truncate">{h.name}</span>
                    <span className="text-xs text-muted-foreground">{ids.includes(h.wooId) ? "seçili" : h.sku ?? ""}</span>
                  </button>
                ))}
            </div>
          )}
        </div>
      ) : <p className="text-xs text-muted-foreground">En çok {max} ürün seçilebilir.</p>}
    </div>
  );
}

/** Çoklu seçim ("checks"): işaretlenen seçeneklerin listesi (seçenek sırasıyla). */
function ChecksInput({ field, value, onChange }: { field: PivomartField; value: unknown; onChange: (v: string[]) => void }) {
  const opts = field.options ?? [];
  const list = Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
  return (
    <div className="grid gap-1">
      {opts.map((o) => (
        <label key={o.value} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={list.includes(o.value)}
            onChange={(e) => onChange(opts.map((x) => x.value).filter((x) => (x === o.value ? e.target.checked : list.includes(x))))} />
          {o.label}
        </label>
      ))}
    </div>
  );
}

function FieldInput({ field, value, image, onChange, hide, channelId }: { field: PivomartField; value: unknown; image?: string; onChange: (v: unknown) => void; hide?: HideCtl; channelId: string }) {
  switch (field.type) {
    case "textarea":
      return <textarea className="min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm" value={String(value ?? "")} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />;
    case "richtext":
      // Biçimli metin (ör. "Teslimat ve iade" sekmesi): tema kaydederken kendi kses süzgecinden geçirir.
      return <RichEditor name={field.path} defaultValue={String(value ?? "")} onChange={onChange} />;
    case "number":
      return <Input type="number" className="w-40" min={field.min} max={field.max} step={field.step ?? "any"} value={value === null || value === undefined ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} />;
    case "toggle":
      return <Switch checked={!!value && value !== "0"} onCheckedChange={(c) => onChange(c)} />;
    case "color": {
      const v = typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000";
      return (
        <div className="flex items-center gap-2">
          <input type="color" className="h-9 w-12 cursor-pointer rounded border" value={v} onChange={(e) => onChange(e.target.value)} />
          <Input className="w-32 font-mono" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
        </div>
      );
    }
    case "select":
      return (
        <select className={sel} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
          {(field.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
    case "image": {
      const pending = value && typeof value === "object" ? String((value as { url?: string }).url ?? "") : "";
      return (
        <div className="space-y-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {(pending || image) && <img src={pending || image} alt="" className="max-h-14 rounded border bg-white p-1" />}
          <Input placeholder="Yeni görsel adresi (https://…) — kaydedince sitenin medyasına yüklenir" value={pending} onChange={(e) => onChange(e.target.value ? { url: e.target.value } : undefined)} />
        </div>
      );
    }
    case "link":
      return <LinkInput value={value} onChange={onChange} />;
    case "repeater":
      return <RepeaterInput field={field} value={value} onChange={onChange} />;
    case "order":
      return <OrderInput field={field} value={value} onChange={onChange} hide={hide} />;
    case "checks":
      return <ChecksInput field={field} value={value} onChange={onChange} />;
    case "products":
      return <ProductsInput field={field} value={value} channelId={channelId} onChange={onChange} />;
    default:
      return <Input value={String(value ?? "")} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />;
  }
}

/** affiliate: affiliate sitede (PivoAffiliate) Pivomart'ı ANA tema yapmak siteyi bozar → "Etkinleştir" sunulmaz. */
export function PivomartCard({ channelId, appPassword, affiliate = false }: { channelId: string; appPassword: boolean; affiliate?: boolean }) {
  const [st, setSt] = React.useState<PivomartState | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<string>("");
  const [subByTab, setSubByTab] = React.useState<Record<string, string>>({}); // Kalabalık sekmelerde açık alt bölüm.
  const [dirty, setDirty] = React.useState<Record<string, unknown>>({});
  // İç sayfa taşıma sihirbazı: "after" = etkinleştirmenin hemen ardından kendiliğinden açılır (taşınmayan sayfa bozuk görünür).
  const [migrate, setMigrate] = React.useState<null | "manual" | "after">(null);
  // Eklenti listesi: "activate" = Pivomart'a geçiş (seçimler → tema etkinleşir → taşıma sihirbazı), "manage" = her zaman.
  const [plugins, setPlugins] = React.useState<null | "manage" | "activate">(null);
  // Geçiş penceresinde "Taşı" seçilen sayfalar: tema etkinleşince sihirbaz bunları onaysız taşır (seçim orada yapıldı).
  const [autoIds, setAutoIds] = React.useState<number[]>([]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const s = await getPivomartState(channelId);
      setSt(s); setDirty({});
      setTab((t) => t || s.schema[0]?.tab || "");
    } finally { setLoading(false); }
  }, [channelId]);
  React.useEffect(() => { void load(); }, [load]);

  /** skipConfirm: onay eklenti/geçiş penceresinde zaten alındı. */
  const install = async (activate: boolean, skipConfirm = false, migrateIds: number[] = []) => {
    const live = skipConfirm ? true : activate
      ? await confirmDialog({
          title: "Pivomart aktif tema olsun mu?",
          text: "Sitenin görünümü HEMEN değişir: mevcut tema (ör. Woodmart) devre dışı kalır. Elementor ile yapılmış iç sayfalar (Hakkımızda, Teslimat, KVKK…) taşınana kadar bozuk görünür — etkinleştirme biter bitmez \"İç sayfaları taşı\" sihirbazı açılır, o adımı hemen tamamlayın. Geri dönmek için WordPress > Görünüm > Temalar'dan eski temayı etkinleştirebilirsiniz.",
          confirmText: "Evet, etkinleştir", danger: true,
        })
      : await confirmDialog({ title: st?.installed ? "Pivomart güncellensin mi?" : "Pivomart kurulsun mu?", text: "Tema dosyaları siteye yüklenir; aktif tema DEĞİŞMEZ (etkinleştirme ayrı adım).", confirmText: st?.installed ? "Güncelle" : "Kur" });
    if (!live) return;
    setBusy(activate ? "activate" : "install");
    try {
      const r = await installPivomart(channelId, activate);
      if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
      toast.success(r.switched ? `Pivomart v${r.version} aktif tema oldu — şimdi iç sayfaları taşıyın.` : `Pivomart v${r.version} siteye kuruldu.`);
      await load();
      if (r.switched) { setAutoIds(migrateIds); setMigrate("after"); }
    } finally { setBusy(null); }
  };

  /** Geçiş yedeğine dön: eski tema + eklentiler + sayfalar (etkinleştirmeden hemen önceki hâl). */
  const restore = async () => {
    const sn = st?.snapshot;
    if (!sn || !(await confirmDialog({
      title: "Geçiş öncesine dönülsün mü?",
      text: `${sn.at} tarihli yedeğe dönülür: ${sn.theme} yeniden aktif tema olur, eklentiler o andaki gibi açılır/kapanır (${sn.plugins} etkin eklenti), geçişte değişen ${sn.pages} sayfanın içeriği ve durumu geri yazılır. Pivomart ayarları silinmez; tema sitede kurulu kalır.`,
      confirmText: "Geri al", danger: true,
    }))) return;
    setBusy("restore");
    try {
      const r = await restorePivomart(channelId);
      if (!r.ok) { toast.error(r.error ?? "Geri alınamadı"); return; }
      toast.success(`Geri alındı: ${r.theme} aktif, ${r.pages} sayfa geri yazıldı.`);
      if (r.missing?.length) toast.warning(`Siteden silinmiş ${r.missing.length} eklenti geri getirilemedi: ${r.missing.join(", ")}`, { duration: 15000 });
      await load();
    } finally { setBusy(null); }
  };

  const dropSnapshot = async () => {
    if (!(await confirmDialog({ title: "Geçiş yedeği silinsin mi?", text: "Geçiş sorunsuz bittiyse yedeğe gerek yok. Silince \"Geri al\" kullanılamaz (eski tema yine WordPress > Görünüm > Temalar'dan etkinleştirilebilir).", confirmText: "Sil", danger: true }))) return;
    setBusy("drop");
    try {
      const r = await dropPivomartSnapshot(channelId);
      if (!r.ok) { toast.error(r.error ?? "Silinemedi"); return; }
      toast.success("Geçiş yedeği silindi.");
      await load();
    } finally { setBusy(null); }
  };

  const save = async () => {
    setBusy("save");
    try {
      const r = await savePivomartSettings(channelId, dirty);
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      toast.success(`${r.saved?.length ?? 0} ayar siteye kaydedildi${r.ignored?.length ? ` · ${r.ignored.length} alan tanınmadı` : ""}.`);
      await load();
    } finally { setBusy(null); }
  };

  const flush = async () => {
    setBusy("flush");
    try {
      const r = await flushPivomartCache(channelId);
      if (r.ok) toast.success("Pivomart önbelleği temizlendi."); else toast.error(r.error ?? "Temizlenemedi");
    } finally { setBusy(null); }
  };

  if (loading) return <Card><CardContent className="flex items-center gap-2 py-4 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Pivomart durumu kontrol ediliyor…</CardContent></Card>;
  if (!st) return null;

  const outdated = st.installed && cmpVer(st.version, st.latest) < 0;
  const current = st.schema.find((t) => t.tab === tab) ?? st.schema[0];
  const val = (path: string) => (path in dirty ? dirty[path] : st.values[path]);
  const dirtyCount = Object.keys(dirty).length;
  const setField = (path: string, v: unknown) => setDirty((d) => {
    const next = { ...d };
    if (v === undefined) delete next[path]; else next[path] = v;
    return next;
  });
  // Sıralama alanının göster/gizle eşi ("checks", X_order ↔ X_hidden) kendi satırında değil, sıralamanın satırlarında düzenlenir.
  const fields = current?.fields ?? [];
  const hideOf = (f: PivomartField) => (f.type === "order" ? fields.find((x) => x.type === "checks" && x.path === hiddenPathFor(f.path)) : undefined);
  const embedded = new Set(fields.map(hideOf).filter((x): x is PivomartField => !!x).map((x) => x.path));
  // Alt bölümler temanın şemasından gelir; eski tema/eklentide "group" yoksa sekme eskisi gibi düz listelenir.
  const groupOf = (f: PivomartField) => f.group || "Diğer";
  const groups = fields.some((f) => f.group) ? [...new Set(fields.map(groupOf))] : [];
  const picked = current ? subByTab[current.tab] : undefined;
  const activeGroup = picked && groups.includes(picked) ? picked : groups[0];

  return (
    <Card>
      <CardContent className="space-y-4 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Store className="size-5 text-[var(--link)]" />
          <div className="font-medium">Pivomart teması</div>
          {!st.supported ? <Badge variant="outline">eklenti güncel değil</Badge>
            : !st.installed ? <Badge variant="outline">kurulu değil</Badge>
            : st.active ? <Badge variant="success">aktif · v{st.version}</Badge>
            : <Badge variant="secondary">kurulu (pasif) · v{st.version}</Badge>}
          {outdated && <Badge variant="outline">v{st.latest} mevcut</Badge>}
          <div className="ml-auto flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => void load()} disabled={!!busy}><RefreshCw className="size-4" /> Yenile</Button>
            {st.supported && appPassword && (!st.installed || outdated) && (
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => install(false)}>
                {busy === "install" ? <Loader2 className="size-4 animate-spin" /> : <DownloadCloud className="size-4" />} {st.installed ? `Güncelle (v${st.latest})` : "Siteye kur"}
              </Button>
            )}
            {st.supported && appPassword && st.installed && !st.active && !affiliate && (
              <Button size="sm" variant="outline" disabled={!!busy || !st.canMigrate} onClick={() => setPlugins("activate")}
                title={st.canMigrate ? undefined : "Önce eklentiyi ≥0.68.0'a güncelleyin (iç sayfa taşıma)"}>
                {busy === "activate" ? <Loader2 className="size-4 animate-spin" /> : <Power className="size-4" />} Etkinleştir
              </Button>
            )}
            {st.active && st.manageable && (
              <Button size="sm" variant="ghost" disabled={!!busy} onClick={flush}>{busy === "flush" ? <Loader2 className="size-4 animate-spin" /> : <Eraser className="size-4" />} Önbelleği temizle</Button>
            )}
            {st.canMigrate && appPassword && (
              <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => setPlugins("manage")}><Puzzle className="size-4" /> Eklentiler</Button>
            )}
            {st.active && st.canMigrate && appPassword && (
              <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => setMigrate("manual")}><ArrowRightLeft className="size-4" /> İç sayfaları taşı</Button>
            )}
          </div>
        </div>

        {!st.ok && st.error && <p className="flex items-center gap-2 rounded-md bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300"><AlertTriangle className="size-4" /> {st.error}</p>}
        {!st.supported && st.ok && <p className="text-sm text-muted-foreground">Pivomart yönetimi Velocity eklentisi ≥0.67.0 ister — Tasarım &gt; Eklenti &amp; Sürümler sekmesindeki &quot;Uzaktan Güncelle&quot; ile eklentiyi güncelleyin.</p>}
        {st.supported && !appPassword && <p className="text-sm text-muted-foreground">Tema kurulumu ve ayarları için site bağlantısı WordPress Uygulama Şifresi (App Password) ile olmalı.</p>}
        {st.installed && !st.active && affiliate && <p className="text-sm text-muted-foreground">Affiliate sitede Pivomart ana tema olarak etkinleştirilmez (PivoAffiliate devre dışı kalırdı); tema seçimi Affiliate Mağaza Kurucu&apos;dan yapılır.</p>}
        {st.installed && !st.active && !affiliate && <p className="text-sm text-muted-foreground">Tema kurulu ama aktif değil. Ayarlar tema aktifken düzenlenir.{st.supported && !st.canMigrate ? " Etkinleştirmeden önce eklentiyi ≥0.68.0'a güncelleyin — iç sayfa taşıma bu sürümle gelir; taşınmayan Elementor sayfaları yeni temada bozuk görünür." : ""}</p>}
        {st.active && st.pages && (st.pages.text > 0 || st.pages.layout > 0) && (
          <div className="flex flex-wrap items-start gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <div className="min-w-0 flex-1 space-y-0.5">
              {st.pages.text > 0 && <p><b>{st.pages.text} iç sayfa hâlâ Elementor düzeninde</b> — Pivomart&apos;ta bozuk görünür. Taşıyınca sade, temaya uygun içerik olur.</p>}
              {st.pages.layout > 0 && <p>{st.pages.layout} sayfa ürün/vitrin parçacığı içeriyor; bunlar metin değil — sitede Pivomart &gt; Sayfa düzenleri ile yeniden kurulmalı.</p>}
            </div>
            {st.pages.text > 0 && appPassword && <Button size="sm" disabled={!!busy} onClick={() => setMigrate("manual")}><ArrowRightLeft className="size-4" /> Şimdi taşı</Button>}
          </div>
        )}
        {st.snapshot && appPassword && (
          <div className="flex flex-wrap items-center gap-3 rounded-md border px-3 py-2 text-sm">
            <History className="size-4 shrink-0 text-muted-foreground" />
            <p className="min-w-0 flex-1">Geçiş öncesi yedek: <b>{st.snapshot.at}</b> · {st.snapshot.theme} · {st.snapshot.plugins} etkin eklenti · {st.snapshot.pages} sayfa.
              <span className="text-muted-foreground"> Sorun olursa bu ana dönebilirsiniz.</span></p>
            <Button size="sm" variant="outline" disabled={!!busy} onClick={restore}>{busy === "restore" ? <Loader2 className="size-4 animate-spin" /> : <History className="size-4" />} Geri al</Button>
            <Button size="sm" variant="ghost" disabled={!!busy} onClick={dropSnapshot}>{busy === "drop" ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Yedeği sil</Button>
          </div>
        )}
        {st.active && !st.manageable && st.reason && <p className="text-sm text-muted-foreground">{st.reason}</p>}

        {st.active && st.manageable && current && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1 border-b">
              {st.schema.map((t) => (
                <button key={t.tab} type="button" onClick={() => setTab(t.tab)}
                  className={`border-b-2 px-3 py-2 text-sm ${t.tab === current.tab ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
                  {t.title}{t.fields.some((f) => f.path in dirty) ? " •" : ""}
                </button>
              ))}
            </div>
            {current.intro && <p className="text-xs text-muted-foreground">{current.intro}</p>}
            {groups.length > 0 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${current.title} bölümleri`}>
                {groups.map((g) => (
                  <button key={g} type="button" aria-pressed={g === activeGroup} onClick={() => setSubByTab((m) => ({ ...m, [current.tab]: g }))}
                    className={`rounded-full border px-3 py-1 text-xs ${g === activeGroup ? "border-primary bg-primary/10 font-medium text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                    {g}{fields.some((f) => groupOf(f) === g && f.path in dirty) ? " •" : ""}
                  </button>
                ))}
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              {current.fields.filter((f) => !embedded.has(f.path) && (!activeGroup || groupOf(f) === activeGroup)).map((f) => {
                const h = hideOf(f);
                return (
                  <div key={f.path} className={`space-y-1.5 ${f.type === "repeater" || f.type === "order" || f.type === "checks" || f.type === "products" || f.type === "textarea" || f.type === "richtext" || f.type === "link" ? "md:col-span-2" : ""}`}>
                    <Label className="text-sm">{f.label}</Label>
                    <FieldInput field={f} value={val(f.path)} image={st.images[f.path]} channelId={channelId} onChange={(v) => setField(f.path, v)}
                      hide={h ? { field: h, value: val(h.path), onChange: (v) => setField(h.path, v) } : undefined} />
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-end gap-2 border-t pt-3">
              {dirtyCount > 0 && <span className="text-xs text-muted-foreground">{dirtyCount} değişiklik</span>}
              <Button variant="outline" size="sm" disabled={!dirtyCount || !!busy} onClick={() => setDirty({})}>Vazgeç</Button>
              <Button size="sm" disabled={!dirtyCount || !!busy} onClick={save}>{busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Siteye kaydet</Button>
            </div>
          </div>
        )}
        {st.active && st.manageable && <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><CheckCircle2 className="size-3.5 text-emerald-600" /> Ayarlar doğrudan sitedeki temaya yazılır (temanın kendi kurallarıyla doğrulanır); panelde ayrıca saklanmaz.</p>}
      </CardContent>
      {plugins && <PivomartPluginsModal channelId={channelId} activate={plugins === "activate"} onClose={() => { setPlugins(null); void load(); }}
        onActivate={(ids) => install(true, true, ids)} />}
      {migrate && <PivomartMigrateModal channelId={channelId} afterActivate={migrate === "after"} autoRun={migrate === "after" ? autoIds : undefined}
        onClose={() => { setMigrate(null); setAutoIds([]); void load(); }} />}
    </Card>
  );
}
