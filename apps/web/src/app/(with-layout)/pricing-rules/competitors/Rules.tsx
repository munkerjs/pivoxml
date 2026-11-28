"use client";
// Otomatik Fiyatlama (repricing): kurallar okunur cümle kartları + satır içi aç/kapa; formda 5 etki tipi ve canlı örnek hesap.
import React from "react";
import { toast } from "sonner";
import { Bot, ChevronDown, HelpCircle, Loader2, Pencil, Plus, ShieldCheck, Trash2, Wrench } from "lucide-react";
import type { RepricingRuleRow, BrandCategoryFacets } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Switch } from "@/components/ui/switch";
import { confirmDialog } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import { computeReprice, type RepriceEffectType } from "@/lib/scraper/reprice";
import { saveRule, removeRule, fixOrphanReprices, getScopeFacets, setRuleActive, type CompProduct, type CompetitorDashboard } from "./actions";
import { ProductDrawerHost } from "./Comparison";
import { Pill, effectText, scopeText, tl, ruleFor, pct } from "./ui";

const sel = "h-(--control-h) w-full rounded-md border border-input bg-transparent px-3 text-sm";
const EFFECTS: { v: RepriceEffectType; label: string; unit: "%" | "₺" | null }[] = [
  { v: "percent_below", label: "Rakibin % altına in", unit: "%" }, { v: "fixed_below", label: "Rakibin ₺ altına in", unit: "₺" },
  { v: "percent_above", label: "Rakibin % üstünde dur", unit: "%" }, { v: "fixed_above", label: "Rakibin ₺ üstünde dur", unit: "₺" },
  { v: "close_on_removal", label: "Rakip kaldırırsa satışa kapat", unit: null },
];

export function Rules({ data, reload }: { data: CompetitorDashboard; reload: () => void }) {
  const { rules, products } = data;
  // Ürün paneli bu sekmede açılır (sekme değişmez).
  const [drawer, setDrawer] = React.useState<CompProduct | null>(null);
  const onOpenProduct = (key: string) => setDrawer(products.find((p) => p.key === key || p.mscId === key) ?? null);
  const [openRule, setOpenRule] = React.useState<string | null>(null);
  // Kuralın kapsadığı takipli ürünler: ürüne uyan İLK aktif kural bu kural olanlar (motorla aynı seçim).
  const productsOf = (r: RepricingRuleRow) => products.filter((p) => p.mscId && (r.isActive ? ruleFor(rules, p, r.effectType !== "close_on_removal")?.id === r.id : scopeMatches(r, p)));
  const [edit, setEdit] = React.useState<RepricingRuleRow | null | "new">(null);
  const [fixing, setFixing] = React.useState(false);
  const [toggling, setToggling] = React.useState<string | null>(null);
  const nameOf = (id: string | null) => products.find((p) => p.mscId === id)?.name;
  // Satırlar ürün × site; sayım ürün başına (en az bir sitede uygulanıyorsa).
  const affected = (r: RepricingRuleRow) => new Set(products.filter((p) => p.repriced && p.repriceRuleId === r.id).map((p) => p.mscId)).size;

  const toggle = async (r: RepricingRuleRow, on: boolean) => {
    setToggling(r.id);
    const res = await setRuleActive(r.id, on);
    setToggling(null);
    if (res.ok) { toast.success(on ? "Kural açıldı — rakiplerin son fiyatına göre hemen uygulandı." : "Kural kapatıldı — etkilenen ürünler normal fiyata döndü."); reload(); }
    else toast.error("Değiştirilemedi");
  };
  const del = async (r: RepricingRuleRow) => {
    if (!(await confirmDialog({ title: "Kural silinsin mi?", text: `“${r.name}” silinecek; bu kuralla değişen fiyatlar normal fiyata döner ve sitelere gönderilir.`, danger: true, confirmText: "Sil" }))) return;
    const res = await removeRule(r.id);
    if (res.ok) { toast.success(res.reverted ? `Kural silindi — ${res.reverted} ürün normal fiyata döndü.` : "Kural silindi."); reload(); }
  };
  const runFixOrphans = async () => {
    setFixing(true);
    const r = await fixOrphanReprices();
    setFixing(false);
    if (r.ok) toast.success(r.reverted ? `${r.reverted} üründe takılı kalan otomatik fiyat temizlendi ve sitelere gönderildi.` : "Takılı kalan otomatik fiyat yok.");
    else toast.error("İşlem başarısız");
  };
  const sorted = [...rules].sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name, "tr"));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">Rakip fiyatı değişince fiyatınızı kurala göre otomatik ayarlar. Kâr marjı tabanının altına asla inilmez.</p>
        <Button size="sm" variant="ghost" disabled={fixing} onClick={runFixOrphans} title="Kuralı silinmiş ürünlerde takılı kalan otomatik fiyatları temizler">{fixing ? <Loader2 className="size-4 animate-spin" /> : <Wrench className="size-4" />} Takılı fiyatları temizle</Button>
        <Button size="sm" onClick={() => setEdit("new")}><Plus className="size-4" /> Yeni kural</Button>
      </div>
      <Handbook />
      {sorted.length === 0 ? (
        <div className="rounded-xl border border-dashed px-6 py-12 text-center">
          <Bot className="mx-auto mb-3 size-8 text-muted-foreground" />
          <h3 className="font-semibold">Henüz otomatik fiyat kuralı yok</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Örneğin “Kırtasiye kategorisinde en ucuz rakibin %2 altına in, %10 kârın altına inme”.</p>
          <Button className="mt-4" onClick={() => setEdit("new")}><Plus className="size-4" /> İlk kuralı oluştur</Button>
        </div>
      ) : (
        <ul className="space-y-2">
          {sorted.map((r) => (
            <li key={r.id} className={cn("flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3", !r.isActive && "opacity-60")}>
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", r.isActive ? "bg-[var(--brand-soft)] text-[var(--brand-strong)]" : "bg-muted text-muted-foreground")}><Bot className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{r.name}</span>
                  {r.isActive ? <Pill tone="success">Aktif</Pill> : <Pill tone="neutral">Kapalı</Pill>}
                  {affected(r) > 0 && <Pill tone="brand">{affected(r)} üründe uygulanıyor</Pill>}
                </div>
                <p className="text-sm text-muted-foreground">
                  {r.scope === "product" && r.scopeValue && products.some((p) => p.mscId === r.scopeValue)
                    ? <button type="button" className="font-medium text-[var(--link)] hover:underline" onClick={() => onOpenProduct(r.scopeValue!)}>{scopeText(r, nameOf(r.scopeValue))}</button>
                    : scopeText(r, nameOf(r.scopeValue))} <b className="text-foreground">{effectText(r.effectType, r.effectValue)}</b>
                  {r.effectType !== "close_on_removal" && <> · <ShieldCheck className="inline size-3.5" /> en az %{Number(r.minMarginPct).toLocaleString("tr-TR")} kâr</>}
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                {toggling === r.id ? <Loader2 className="size-4 animate-spin" /> : <Switch checked={r.isActive} onCheckedChange={(v) => toggle(r, v)} aria-label={`${r.name} aç/kapa`} />}
              </label>
              <Button size="sm" variant="ghost" onClick={() => setOpenRule((o) => (o === r.id ? null : r.id))} title="Bu kuralın kapsadığı takipli ürünler">
                Ürünler ({productsOf(r).length}) <ChevronDown className={cn("size-4 transition-transform", openRule === r.id && "rotate-180")} />
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEdit(r)}><Pencil className="size-4" /> Düzenle</Button>
              <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-destructive" onClick={() => del(r)} title="Sil"><Trash2 className="size-4" /></Button>
              {openRule === r.id && <RuleProducts items={productsOf(r)} onOpen={onOpenProduct} />}
            </li>
          ))}
        </ul>
      )}
      <ProductDrawerHost product={drawer} data={data} reload={reload} onClose={() => setDrawer(null)} />
      <Modal open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "Yeni otomatik fiyat kuralı" : "Kuralı düzenle"} className="max-w-xl">
        {edit !== null && <RuleForm row={edit === "new" ? null : edit} productName={edit !== "new" ? nameOf(edit.scopeValue) : undefined} onDone={(ok) => { setEdit(null); if (ok) reload(); }} />}
      </Modal>
    </div>
  );
}

/** Kural kapalıyken kapsam (motor seçimi değil, yalnız kapsam eşleşmesi). */
function scopeMatches(r: RepricingRuleRow, p: CompProduct): boolean {
  const v = (r.scopeValue ?? "").toLocaleLowerCase("tr");
  return r.scope === "all" || (r.scope === "product" && r.scopeValue === p.mscId)
    || (r.scope === "brand" && (p.brand ?? "").toLocaleLowerCase("tr") === v)
    || (r.scope === "category" && (p.category ?? "").toLocaleLowerCase("tr").includes(v));
}

/** Kuralın ürünleri: fiyat (kural öncesi → sitede), en ucuz rakip, fark; tıklayınca ürün paneli (fiyat geçmişi, rakipler). */
function RuleProducts({ items, onOpen }: { items: CompProduct[]; onOpen?: (key: string) => void }) {
  if (!items.length) return <p className="basis-full rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">Bu kuralın kapsamında takipte ürün yok.</p>;
  return (
    <div className="basis-full overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[620px] text-sm">
        <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
          <tr><th className="px-3 py-1.5">Ürün</th><th className="px-3 py-1.5 text-right">Fiyatın</th><th className="px-3 py-1.5 text-right">En ucuz rakip</th><th className="px-3 py-1.5 text-right">Fark</th><th className="px-3 py-1.5">Kural</th></tr>
        </thead>
        <tbody className="divide-y">
          {items.map((p) => (
            <tr key={p.key} className={cn(onOpen && "cursor-pointer hover:bg-muted/30")} onClick={() => onOpen?.(p.key)}>
              <td className="max-w-[320px] px-3 py-1.5"><span className="line-clamp-1 font-medium text-[var(--link)]">{p.name}</span><span className="block truncate text-[11px] text-muted-foreground">{[p.siteName ?? (p.mscId ? "Yayında değil" : null), p.sku, p.brand].filter(Boolean).join(" · ")}</span></td>
              <td className="px-3 py-1.5 text-right tabular-nums">
                <div className="font-semibold">{tl(p.ourPrice)}</div>
                {p.repriced && p.basePrice != null && Math.abs(p.basePrice - (p.ourPrice ?? 0)) > 0.005 && <div className="text-[11px] text-muted-foreground line-through">{tl(p.basePrice)}</div>}
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums"><div>{tl(p.best?.scaledPrice ?? p.best?.price)}</div><div className="text-[11px] text-muted-foreground">{p.best?.targetName ?? "—"}</div></td>
              <td className={cn("px-3 py-1.5 text-right tabular-nums text-xs", p.diff != null && p.diff > 0.005 ? "text-[var(--sev-critical)]" : p.diff != null && p.diff < -0.005 ? "text-[var(--sev-success)]" : "")}>{pct(p.diffPct)}</td>
              <td className="px-3 py-1.5 text-xs">{p.repriced ? <Pill tone="brand">Uygulanıyor</Pill> : <span className="text-muted-foreground">Dokunulmadı</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Handbook() {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="rounded-xl border bg-muted/20">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-medium">
        <HelpCircle className="size-4 text-[var(--link)]" /> Otomatik fiyatlama nasıl çalışır? <ChevronDown className={`ml-auto size-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul className="ml-4 list-disc space-y-1 border-t px-4 py-3 text-sm text-muted-foreground">
          <li>Her çekimde ürünün <b>en ucuz rakip fiyatı</b> bulunur ve ürüne uyan ilk aktif kural uygulanır. Kural, fiyat kuralı ya da ürün kartı değişince de rakiplerin son fiyatıyla <b>hemen</b> yeniden hesaplanır.</li>
          <li>Hesap <b>site site</b> yapılır: her sitenin gerçek fiyatı (o sitenin Fiyat Kuralları ve ek kargo dahil) yalnız <b>o siteye bağlı rakiplerle</b> kıyaslanır ve sonuç yalnız o siteye gönderilir. Rakibi olmayan sitede fiyat değişmez. Rakip linkinin hangi sitelerle kıyaslandığı link eklerken/düzenlerken seçilir.</li>
          <li><b>Altına in</b> yalnız indirim yapar: hiçbir sitede fiyatınızı yükseltmez, rakip zaten pahalıysa dokunmaz, rakip zam yaparsa normal fiyatınıza dönersiniz.</li>
          <li>Rakip fiyatı sizinkinin dörtte birinden düşük okunursa okuma hatası sayılır ve o fiyatla indirim yapılmaz (Olaylar'da uyarı görünür).</li>
          <li><b>En az kâr marjı</b> güvenlik tabanıdır: fiyat, net maliyet × (1 + marj) altına inmez.</li>
          <li>Rakip fiyatları KDV'ye göre normalize edilir; kural KDV hariç fiyatınıza uygulanır, sitelere hemen gönderilir.</li>
          <li>Kuralı kapatır ya da silerseniz etkilenen ürünler normal fiyatına döner.</li>
        </ul>
      )}
    </div>
  );
}

function RuleForm({ row, productName, onDone }: { row: RepricingRuleRow | null; productName?: string; onDone: (ok: boolean) => void }) {
  const [f, setF] = React.useState({
    name: row?.name ?? "", scope: row?.scope ?? "all", scopeValue: row?.scopeValue ?? "",
    effectType: (row?.effectType ?? "percent_below") as RepriceEffectType, effectValue: row?.effectValue ?? "2", minMarginPct: row?.minMarginPct ?? "10", isActive: row?.isActive ?? true,
  });
  const [facets, setFacets] = React.useState<BrandCategoryFacets>({ brands: [], categories: [] });
  const [saving, setSaving] = React.useState(false);
  const [ex, setEx] = React.useState({ comp: "100", cost: "70", current: "110" });
  React.useEffect(() => { getScopeFacets().then(setFacets); }, []);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const unit = EFFECTS.find((e) => e.v === f.effectType)?.unit;
  const num = (v: string) => parseFloat(String(v).replace(",", ".")) || 0;
  const result = f.effectType === "close_on_removal" ? null : computeReprice({
    competitorEffective: num(ex.comp), netCostTRY: num(ex.cost), currentSalePrice: num(ex.current),
    effectType: f.effectType, effectValue: num(f.effectValue), minMarginPct: num(f.minMarginPct),
  });
  const floor = num(ex.cost) * (1 + num(f.minMarginPct) / 100);
  const autoName = () => `${f.scope === "all" ? "Tüm ürünler" : f.scope === "product" ? (productName ?? "Ürün") : f.scopeValue || "…"} — ${effectText(f.effectType, f.effectValue)}`;

  const submit = async () => {
    if ((f.scope === "brand" || f.scope === "category") && !f.scopeValue.trim()) { toast.error(f.scope === "brand" ? "Marka seçin." : "Kategori seçin."); return; }
    setSaving(true);
    const r = await saveRule(row?.id ?? null, {
      name: f.name.trim() || autoName(), scope: f.scope as "all", scopeValue: f.scope === "all" ? null : f.scopeValue,
      effectType: f.effectType, effectValue: String(num(f.effectValue)), minMarginPct: String(num(f.minMarginPct)), isActive: f.isActive,
    });
    setSaving(false);
    if (r.ok) { toast.success("Kural kaydedildi — rakiplerin son fiyatına göre hemen uygulandı."); onDone(true); } else toast.error("Kaydedilemedi");
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>Hangi ürünlerde?</Label>
          {f.scope === "product"
            ? <div className="flex h-(--control-h) items-center rounded-md border bg-muted/30 px-3 text-sm">{productName ?? "Tek ürün"}</div>
            : <select className={sel} value={f.scope} onChange={(e) => set("scope", e.target.value as "all")}><option value="all">Tüm takip edilen ürünler</option><option value="brand">Bir markada</option><option value="category">Bir kategoride</option></select>}
        </div>
        {(f.scope === "brand" || f.scope === "category") && (
          <div className="space-y-1.5"><Label>{f.scope === "brand" ? "Marka" : "Kategori (içeren)"}</Label>
            {/* Tüm liste aranır (eskiden datalist ilk 500 ile sınırlıydı → alfabede geride kalan PARKER gibi markalar çıkmıyordu). */}
            <SearchSelect value={f.scopeValue} onChange={(v) => set("scopeValue", v)} options={(f.scope === "brand" ? facets.brands : facets.categories).map((v) => {
                const i = f.scope === "brand" ? facets.brandInfo?.[v] : undefined;
                const others = (i?.variants ?? []).filter((x) => x !== v);
                return { value: v, label: i ? `${v} · ${i.count.toLocaleString("tr-TR")} ürün${others.length ? ` · ${others.join(", ")} yazımı da dahil` : ""}` : v };
              })}
              placeholder={f.scope === "brand" ? "Marka seç ya da yaz (ör. Faber-Castell)" : "Kategori seç ya da yaz (ör. Kalem)"} allLabel="Seçimi temizle" allowCustom />
          </div>
        )}
      </div>
      <div className="space-y-1.5">
        <Label>Ne yapılsın?</Label>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {EFFECTS.map((e) => (
            <button key={e.v} type="button" onClick={() => set("effectType", e.v)}
              className={cn("rounded-lg border px-3 py-2 text-left text-sm", f.effectType === e.v ? "border-[var(--cta)] bg-[color-mix(in_srgb,var(--cta)_7%,transparent)] font-medium" : "text-muted-foreground hover:bg-muted/50", e.v === "close_on_removal" && "sm:col-span-2")}>
              {e.label}
            </button>
          ))}
        </div>
      </div>
      {unit && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Miktar ({unit})</Label><Input inputMode="decimal" value={f.effectValue} onChange={(e) => set("effectValue", e.target.value)} /></div>
          <div className="space-y-1.5"><Label>En az kâr marjı (%)</Label><Input inputMode="decimal" value={f.minMarginPct} onChange={(e) => set("minMarginPct", e.target.value)} /><p className="text-[11px] text-muted-foreground">Fiyat net maliyetin bu kadar üstünün altına inmez.</p></div>
        </div>
      )}
      {unit && (
        <div className="rounded-lg border bg-muted/20 p-3 text-sm">
          <div className="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">Örnek hesap</div>
          <div className="grid grid-cols-3 gap-2">
            {([["comp", "En ucuz rakip"], ["cost", "Net maliyetiniz"], ["current", "Şu anki fiyatınız"]] as const).map(([k, l]) => (
              <label key={k} className="space-y-1 text-[11px] text-muted-foreground">{l}<Input inputMode="decimal" value={ex[k]} onChange={(e) => setEx((s) => ({ ...s, [k]: e.target.value }))} className="h-8" /></label>
            ))}
          </div>
          <p className="mt-2">
            {result != null
              ? <>Yeni fiyatınız <b className="text-[var(--sev-success)] tabular-nums">{tl(result)}</b>{Math.abs(result - floor) < 0.005 && <> (kâr tabanı {tl(floor)} devreye girdi)</>}.</>
              : <>Fiyatınız <b>değişmez</b> — {f.effectType.endsWith("below") ? "zaten hedefin altındasınız ya da kâr tabanı " + tl(floor) + " izin vermiyor" : "hedef geçersiz"}.</>}
          </p>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="space-y-1.5"><Label>Kural adı (isteğe bağlı)</Label><Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder={autoName()} /></div>
        <label className="flex h-(--control-h) items-center gap-2 text-sm"><Switch checked={f.isActive} onCheckedChange={(v) => set("isActive", v)} /> Aktif</label>
      </div>
      <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" onClick={() => onDone(false)}>Vazgeç</Button><Button onClick={submit} disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" />} Kaydet</Button></div>
    </div>
  );
}
