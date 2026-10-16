"use client";
// Yönetim > Genel Ayarlar > Tema: yeni tasarım (v2) platform teması düzenleyicisi + canlı önizleme.
// Değer gizli "themeV2" alanıyla formla kaydedilir; düzenlerken panelin kendisine de canlı uygulanır (v2 kabuğundaysa).
import * as React from "react";
import { Bell, Check, ChevronDown, LayoutDashboard, Monitor, Moon, Package, RotateCcw, Search, ShoppingCart, Store, Sun, TriangleAlert, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { SeverityBadge } from "@/components/v2/kit";
import { cn } from "@/lib/utils";
import {
  ACCENT_PRESETS, FONT_OPTIONS, LINK_PRESETS, THEME_V2_DEFAULT, contrast, sanitizeThemeV2, themeV2BaseVars, themeV2Css, themeV2Vars, type ThemeV2,
} from "@/lib/themeV2";

const HEX = /^#[0-9a-fA-F]{6}$/;

export function ThemeV2Editor({ initial }: { initial: Record<string, unknown> }) {
  const saved = React.useMemo(() => sanitizeThemeV2(initial), [initial]);
  const [t, setT] = React.useState<ThemeV2>(saved);
  const [previewMode, setPreviewMode] = React.useState<"light" | "dark">("light");
  const [live, setLive] = React.useState(true);
  const savedRef = React.useRef(saved);
  React.useEffect(() => { savedRef.current = saved; setT(saved); }, [saved]);
  const set = <K extends keyof ThemeV2>(k: K, v: ThemeV2[K]) => setT((p) => ({ ...p, [k]: v }));
  const dirty = JSON.stringify(t) !== JSON.stringify(saved);

  // Panele canlı uygula: ThemeStyle'ın v2 <style>'ını geçici değiştir; sayfadan çıkınca kayıtlı temaya dön.
  React.useEffect(() => {
    const el = document.getElementById("velocity-theme-v2");
    if (el) el.textContent = themeV2Css(live ? t : savedRef.current);
  }, [t, live]);
  React.useEffect(() => () => {
    const el = document.getElementById("velocity-theme-v2");
    if (el) el.textContent = themeV2Css(savedRef.current);
  }, []);

  const [inV2, setInV2] = React.useState(true);
  React.useEffect(() => { setInV2(!!document.querySelector('[data-shell="v2"]')); }, []);
  const lightVars = themeV2Vars(t, "light");
  const ctaRatio = contrast(lightVars["--cta"], lightVars["--cta-foreground"]);

  return (
    <div className="grid gap-5 xl:grid-cols-[380px_minmax(0,1fr)]">
      <input type="hidden" name="themeV2" value={JSON.stringify(t)} />

      {/* ── Ayarlar ── */}
      <div className="space-y-5">
        <Group title="Varsayılan arayüz" desc="Tercih yapmamış kullanıcılar hangi tasarımla açılsın? Kullanıcı üst çubuktan kendisi değiştirebilir.">
          <Cards value={t.defaultUi} onChange={(v) => set("defaultUi", v)} cols={2}
            options={[{ value: "v1", label: "Klasik", icon: <LayoutDashboard className="size-4" /> }, { value: "v2", label: "Yeni tasarım", icon: <Wand2 className="size-4" /> }]} />
        </Group>

        <Group title="Görünüm modu" desc="Varsayılan çalışma alanı rengi. Kullanıcının kendi seçimi (ay/güneş düğmesi) önceliklidir.">
          <Cards value={t.mode} onChange={(v) => set("mode", v)}
            options={[{ value: "light", label: "Açık", icon: <Sun className="size-4" /> }, { value: "dark", label: "Koyu", icon: <Moon className="size-4" /> }, { value: "system", label: "Sistem", icon: <Monitor className="size-4" /> }]} />
        </Group>

        <Group title="Marka rengi" desc="Aktif menü çizgisi, rozetler, logo kutusu ve vurgular.">
          <Swatches value={t.accent} presets={ACCENT_PRESETS} onChange={(v) => set("accent", v)} />
        </Group>

        <Group title="Birincil buton" desc="Kaydet, Yayınla gibi ana eylemler. Metin okunaklı kalsın diye renk gerekirse otomatik koyulaştırılır.">
          <Cards value={t.ctaMode} onChange={(v) => set("ctaMode", v)}
            options={[{ value: "accent", label: "Marka rengi" }, { value: "neutral", label: "Nötr (siyah)" }, { value: "custom", label: "Özel renk" }]} />
          {t.ctaMode === "custom" && <div className="mt-2"><Swatches value={t.cta} presets={ACCENT_PRESETS} onChange={(v) => set("cta", v)} /></div>}
          <p className={cn("mt-2 text-[11px]", ctaRatio >= 4.5 ? "text-muted-foreground" : "text-[var(--sev-warning-fg)]")}>
            Buton metni kontrastı {ctaRatio.toFixed(1)}:1 {ctaRatio >= 4.5 ? "· WCAG AA uygun" : "· düşük"}
          </p>
        </Group>

        <Group title="Bağlantı rengi" desc="Metin içi bağlantılar, seçili sekme çizgisi, tablo satır vurgusu.">
          <Swatches value={t.link} presets={LINK_PRESETS} onChange={(v) => set("link", v)} />
        </Group>

        <Group title="Üst çubuk">
          <Cards value={t.topbar} onChange={(v) => set("topbar", v)} cols={4}
            options={[
              { value: "navy", label: "Lacivert", chip: "#0f1b2d" }, { value: "black", label: "Siyah", chip: "#18181b" },
              { value: "accent", label: "Marka", chip: themeV2Vars({ ...t, topbar: "accent" }, "light")["--topbar"] }, { value: "light", label: "Açık", chip: "#ffffff" },
            ]} />
        </Group>

        <Group title="Kenar menü">
          <Cards value={t.sidebar} onChange={(v) => set("sidebar", v)} cols={4}
            options={[
              { value: "blue", label: "Mavi", chip: "#eff6ff" }, { value: "neutral", label: "Nötr", chip: "#f4f4f5" },
              { value: "white", label: "Beyaz", chip: "#ffffff" }, { value: "accent", label: "Marka tonu", chip: themeV2Vars({ ...t, sidebar: "accent" }, "light")["--sidebar"] },
            ]} />
        </Group>

        <Group title="Sayfa zemini" desc="Kartların arkasındaki tuval (koyu modda her zaman koyu).">
          <Cards value={t.canvas} onChange={(v) => set("canvas", v)} cols={2}
            options={[{ value: "gray", label: "Açık gri", chip: "#f3f4f6" }, { value: "white", label: "Beyaz", chip: "#ffffff" }]} />
        </Group>

        <Group title="Yazı tipi">
          <div className="relative">
            <select value={t.font} onChange={(e) => set("font", e.target.value as ThemeV2["font"])}
              className="h-(--control-h) w-full appearance-none rounded-md border border-input bg-background px-3 pr-8 text-sm">
              {FONT_OPTIONS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          </div>
        </Group>

        <Group title="Köşe yuvarlaklığı" desc={`${t.radius}px — 0 keskin, 14 yumuşak.`}>
          <input type="range" min={0} max={14} step={1} value={t.radius} onChange={(e) => set("radius", Number(e.target.value))} className="w-full accent-[var(--cta)]" aria-label="Köşe yuvarlaklığı" />
          <div className="mt-1 flex justify-between text-[10px] text-muted-foreground"><span>Keskin</span><span>Varsayılan 6px</span><span>Yumuşak</span></div>
        </Group>

        <Group title="Arayüz yoğunluğu" desc="Varsayılan ölçek. Kullanıcı hesap menüsünden kendisi değiştirebilir.">
          <Cards value={t.density} onChange={(v) => set("density", v)} cols={2}
            options={[{ value: "compact", label: "Kompakt · veri odaklı" }, { value: "comfortable", label: "Rahat · ferah" }]} />
        </Group>

        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          <Button type="button" variant="outline" size="sm" onClick={() => setT(THEME_V2_DEFAULT)}><RotateCcw className="size-4" /> Varsayılana dön</Button>
          {dirty && <Button type="button" variant="ghost" size="sm" onClick={() => setT(saved)}>Değişiklikleri geri al</Button>}
          {dirty && <span className="text-xs font-medium text-[var(--sev-warning-fg)]">Kaydedilmemiş değişiklik var</span>}
        </div>
      </div>

      {/* ── Canlı önizleme ── */}
      <div className="min-w-0 xl:sticky xl:top-16 xl:self-start">
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Canlı tasarım sistemi</span>
          <div className="ml-auto flex items-center gap-1 rounded-md border p-0.5">
            {(["light", "dark"] as const).map((m) => (
              <button key={m} type="button" onClick={() => setPreviewMode(m)} className={cn("inline-flex items-center gap-1 rounded px-2 py-1 text-xs", previewMode === m ? "bg-muted font-medium" : "text-muted-foreground")}>
                {m === "light" ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}{m === "light" ? "Açık" : "Koyu"}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs" title={inV2 ? "" : "Siz klasik arayüzdesiniz; canlı uygulama yalnız yeni tasarımda görünür"}>
            <Switch checked={live} onCheckedChange={setLive} /> Panele canlı uygula
          </label>
        </div>
        <Preview t={t} mode={previewMode} />
        <p className="mt-2 text-xs text-muted-foreground">
          Kaydedince yeni tasarımı kullanan herkese uygulanır. Klasik arayüz renkleri aşağıdaki ayrı bölümden yönetilir.
          {!inV2 && " Şu an klasik arayüzdesiniz — panelde canlı görmek için üst çubuktan “Yeni tasarım”a geçin."}
        </p>
      </div>
    </div>
  );
}

// ── Önizleme: kendi CSS değişkenleriyle izole (yönetici hangi tasarımda olursa olsun v2 görünür) ─────────────────
function Preview({ t, mode }: { t: ThemeV2; mode: "light" | "dark" }) {
  const vars = { ...themeV2BaseVars(mode, t.density), ...themeV2Vars(t, mode) };
  const style = { ...vars, fontFamily: "var(--vt-font)", background: "var(--canvas)", color: "var(--foreground)" } as React.CSSProperties;
  const tokens: [string, string, string][] = [
    ["Vurgu", "--brand", "#fff"], ["Buton", "--cta", "var(--cta-foreground)"], ["Bağlantı", "--link", "#fff"],
    ["Üst çubuk", "--topbar", "var(--topbar-foreground)"], ["Kenar menü", "--sidebar", "var(--sidebar-foreground)"], ["Yüzey", "--surface", "var(--foreground)"],
  ];
  return (
    <div className={cn("overflow-hidden rounded-xl border text-sm", mode === "dark" && "dark")} style={style}>
      {/* Mini kabuk */}
      <div className="flex h-10 items-center gap-2 px-3" style={{ background: "var(--topbar)", color: "var(--topbar-foreground)" }}>
        <span className="grid size-6 place-items-center rounded-md text-[12px] font-bold text-white" style={{ background: "var(--brand)" }}>P</span>
        <span className="text-[13px] font-semibold">PivoXML</span>
        <span className="mx-auto hidden h-7 w-64 items-center gap-2 rounded-md px-2 text-[12px] sm:flex" style={{ background: "var(--topbar-input)", color: "var(--topbar-muted)", border: "1px solid var(--topbar-border)" }}>
          <Search className="size-3.5" /> Ürün ya da sayfa ara… <span className="ml-auto text-[10px]">⌘K</span>
        </span>
        <Bell className="ml-auto size-4 sm:ml-0" style={{ color: "var(--topbar-muted)" }} />
        <span className="grid size-6 place-items-center rounded-full text-[11px] font-semibold text-white" style={{ background: "var(--brand)" }}>ME</span>
      </div>
      <div className="flex">
        <aside className="hidden w-44 shrink-0 space-y-0.5 border-r p-2 sm:block" style={{ background: "var(--sidebar)", color: "var(--sidebar-foreground)", borderColor: "var(--sidebar-border)" }}>
          {[{ i: LayoutDashboard, l: "Genel Bakış" }, { i: Package, l: "Yayınlanan Ürünler", on: true, n: 12 }, { i: ShoppingCart, l: "Siparişler" }, { i: Store, l: "Siteler" }].map(({ i: I, l, on, n }) => (
            <div key={l} className="relative flex items-center gap-2 px-2 py-1.5 text-[12px]"
              style={{ borderRadius: "var(--radius)", ...(on ? { background: "var(--sidebar-accent)", color: "var(--sidebar-accent-foreground)", fontWeight: 600 } : {}) }}>
              {on && <span className="absolute inset-y-1 -left-2 w-[3px] rounded-r" style={{ background: "var(--brand)" }} />}
              <I className="size-3.5" style={on ? { color: "var(--brand)" } : undefined} />{l}
              {n && <span className="ml-auto rounded px-1 text-[10px] font-semibold" style={{ background: "var(--brand-soft)", color: "var(--brand-strong)" }}>{n}</span>}
            </div>
          ))}
        </aside>
        <div className="min-w-0 flex-1 space-y-3 p-3">
          {/* Renk sistemi */}
          <div className="grid grid-cols-3 gap-2 lg:grid-cols-6">
            {tokens.map(([label, v, fg]) => (
              <div key={v} className="flex h-16 flex-col justify-end border p-2" style={{ background: `var(${v})`, color: fg, borderRadius: "var(--card-radius)", borderColor: "var(--border)" }}>
                <span className="text-[11px] font-medium">{label}</span>
                <span className="font-mono text-[9px] opacity-80">{String(vars[v] ?? "").slice(0, 7)}</span>
              </div>
            ))}
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card title="Butonlar ve durumlar">
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm">Birincil buton</Button>
                <Button type="button" size="sm" variant="outline">İkincil</Button>
                <Button type="button" size="sm" variant="ghost">Hayalet</Button>
                <Button type="button" size="sm" variant="destructive">Sil</Button>
                <Button type="button" size="sm" disabled>Pasif</Button>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <SeverityBadge severity="success">Aktif</SeverityBadge>
                <SeverityBadge severity="warning">İnceleniyor</SeverityBadge>
                <SeverityBadge severity="notice">Bilgilendirme</SeverityBadge>
                <SeverityBadge severity="critical">Hata</SeverityBadge>
                <span className="inline-flex h-[18px] items-center rounded-sm px-1.5 text-[11px] font-semibold" style={{ background: "var(--brand-soft)", color: "var(--brand-strong)" }}>Yeni</span>
              </div>
              <p className="mt-3 text-[13px]">Ayrıntılar için <a href="#" onClick={(e) => e.preventDefault()} className="font-medium underline-offset-2 hover:underline" style={{ color: "var(--link)" }}>senkron raporuna</a> bakın.</p>
            </Card>
            <Card title="Örnek form">
              <div className="space-y-2">
                <Input placeholder="Ürün adı" defaultValue="Kraf Markör Siyah" />
                <div className="flex gap-2">
                  <Input placeholder="Fiyat" defaultValue="149,90" className="w-28" />
                  <select className="h-(--control-h) flex-1 rounded-md border border-input bg-transparent px-2 text-sm"><option>%20 KDV</option></select>
                </div>
                <label className="flex items-center gap-2 text-[13px]"><Switch defaultChecked /> Stok bitince satışa kapat</label>
              </div>
            </Card>
          </div>

          <Card title="Tipografi">
            <div className="text-[26px] leading-tight font-bold tracking-tight">Daha net bir bakış.</div>
            <p className="mt-1 max-w-prose text-[13px]" style={{ color: "var(--muted-foreground)" }}>İyi bir çalışma alanı doğru bilgiye rahatça ulaşmanızı sağlar. Renk, ritim ve okunaklılık birlikte çalışır — ğüşıöç İĞÜŞÖÇ 0123456789.</p>
          </Card>

          <Card title="Tablo" flush>
            <table className="w-full text-[12px]">
              <thead><tr style={{ background: "var(--muted)", color: "var(--muted-foreground)" }}>
                <th className="px-3 py-1.5 text-left font-medium">Ürün</th><th className="px-3 py-1.5 text-right font-medium">Fiyat</th><th className="px-3 py-1.5 text-right font-medium">Stok</th><th className="px-3 py-1.5 text-left font-medium">Durum</th>
              </tr></thead>
              <tbody>
                {[["A4 Fotokopi Kağıdı", "189,90", 240, "success", "Yayında"], ["Kraf Markör Siyah", "34,50", 0, "critical", "Stok yok"], ["Dosya Klasörü Geniş", "62,00", 18, "warning", "Fiyat değişti"]].map(([n, p, s, sev, l]) => (
                  <tr key={String(n)} className="border-t" style={{ borderColor: "var(--border)" }}>
                    <td className="px-3 py-1.5">{n}</td><td className="px-3 py-1.5 text-right tabular-nums">₺{p}</td><td className="px-3 py-1.5 text-right tabular-nums">{s}</td>
                    <td className="px-3 py-1.5"><SeverityBadge severity={sev as "success"}>{String(l)}</SeverityBadge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <div className="flex items-center gap-2 border px-3 py-2 text-[12px]" style={{ borderRadius: "var(--card-radius)", background: "var(--sev-warning-soft)", color: "var(--sev-warning-fg)", borderColor: "transparent" }}>
            <TriangleAlert className="size-4" /> 3 üründe tedarikçi fiyatı değişti — <span className="font-semibold">İncele</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Card({ title, children, flush = false }: { title: string; children: React.ReactNode; flush?: boolean }) {
  return (
    <section className="border" style={{ background: "var(--surface)", borderColor: "var(--border)", borderRadius: "var(--card-radius)" }}>
      <h4 className="px-3 pt-2.5 pb-2 text-[12px] font-semibold">{title}</h4>
      <div className={flush ? "" : "px-3 pb-3"}>{children}</div>
    </section>
  );
}

// ── Form parçaları ─────────────────────────────────────────────────────────────────────────────────────
function Group({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div><h4 className="text-sm font-semibold">{title}</h4>{desc && <p className="text-xs text-muted-foreground">{desc}</p>}</div>
      {children}
    </section>
  );
}

function Cards<T extends string>({ value, onChange, options, cols = 3 }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; icon?: React.ReactNode; chip?: string }[]; cols?: 2 | 3 | 4 }) {
  return (
    <div className={cn("grid gap-2", cols === 2 ? "grid-cols-2" : cols === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")} role="radiogroup">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)}
            className={cn("flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-center text-xs transition-colors",
              on ? "border-[var(--cta)] bg-[color-mix(in_srgb,var(--cta)_8%,transparent)] font-semibold text-foreground" : "text-muted-foreground hover:bg-muted/50")}>
            {o.icon}
            {o.chip && <span className="h-4 w-8 rounded border" style={{ background: o.chip }} />}
            <span className="leading-tight">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function Swatches({ value, presets, onChange }: { value: string; presets: { hex: string; label: string }[]; onChange: (v: string) => void }) {
  const [hex, setHex] = React.useState(value);
  React.useEffect(() => setHex(value), [value]);
  const custom = !presets.some((p) => p.hex === value);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {presets.map((p) => {
          const on = p.hex === value;
          return (
            <button key={p.hex} type="button" title={p.label} aria-label={p.label} aria-pressed={on} onClick={() => onChange(p.hex)}
              className={cn("grid size-8 place-items-center rounded-full border-2 transition-transform hover:scale-110", on ? "border-foreground" : "border-transparent")}
              style={{ background: p.hex, boxShadow: "inset 0 0 0 1px rgb(0 0 0 / 0.08)" }}>
              {on && <Check className="size-4" style={{ color: contrast(p.hex, "#ffffff") >= 3 ? "#fff" : "#18181b" }} />}
            </button>
          );
        })}
        <label title="Özel renk" className={cn("relative grid size-8 cursor-pointer place-items-center overflow-hidden rounded-full border-2", custom ? "border-foreground" : "border-dashed border-muted-foreground/40")}
          style={{ background: custom ? value : "conic-gradient(#ef4444,#f59e0b,#22c55e,#06b6d4,#6366f1,#ec4899,#ef4444)" }}>
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Özel renk seç" />
        </label>
      </div>
      <div className="flex items-center gap-2">
        <Input value={hex} onChange={(e) => { setHex(e.target.value); if (HEX.test(e.target.value)) onChange(e.target.value.toLowerCase()); }} className="h-8 w-28 font-mono text-xs" aria-label="Renk kodu" />
        <span className="text-[11px] text-muted-foreground">{presets.find((p) => p.hex === value)?.label ?? "Özel renk"}</span>
      </div>
    </div>
  );
}
