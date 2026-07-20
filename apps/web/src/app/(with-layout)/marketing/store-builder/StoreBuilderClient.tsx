"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Sparkles, Store, Wand2, Check, X, AlertTriangle, RefreshCw, Rocket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { confirmDialog } from "@/lib/confirm";
import type { StoreBlueprint, BuildOptions, BuildStep } from "@/lib/storefront/types";
import { planStore, buildStore } from "./actions";

type Channel = { id: string; name: string; storeUrl: string; pluginInstalled: boolean; appPassword: boolean };

export function StoreBuilderClient({ channels }: { channels: Channel[] }) {
  const [prompt, setPrompt] = React.useState("");
  const [storeName, setStoreName] = React.useState("");
  const [planning, setPlanning] = React.useState(false);
  const [bp, setBp] = React.useState<StoreBlueprint | null>(null);

  // Şirket / iletişim (yasal sayfalar için) — plan sonrası düzenlenebilir.
  const [company, setCompany] = React.useState({ legalName: "", email: "", phone: "", address: "", city: "" });

  const [channelId, setChannelId] = React.useState("");
  const [opts, setOpts] = React.useState<BuildOptions>({ provision: true, setupStore: true, publishProducts: true, createPages: true });
  const [building, setBuilding] = React.useState(false);
  const [steps, setSteps] = React.useState<BuildStep[] | null>(null);

  const selChannel = channels.find((c) => c.id === channelId);

  const runPlan = async () => {
    if (!prompt.trim()) { toast.error("Bir niş/istek yazın."); return; }
    setPlanning(true);
    setSteps(null);
    try {
      const r = await planStore({ prompt, storeName: storeName.trim() || undefined });
      if (!r.ok || !r.blueprint) { toast.error(r.error ?? "Plan üretilemedi."); return; }
      setBp(r.blueprint);
      setCompany((c) => ({ ...c, legalName: c.legalName || r.blueprint!.plan.storeName }));
      toast.success("Plan hazır — aşağıdan inceleyin.");
    } catch { toast.error("Plan üretilemedi — bağlantı hatası."); }
    finally { setPlanning(false); }
  };

  const runBuild = async () => {
    if (!bp) return;
    if (!channelId) { toast.error("Kurulacak siteyi seçin."); return; }
    if (opts.createPages && !company.email.trim()) { toast.error("Yasal sayfalar için en az e-posta girin."); return; }
    const site = selChannel;
    const jobs = [opts.provision && "stack kurulumu", opts.setupStore && "mağaza ayarları", "marka kiti", opts.publishProducts && "ürün yayını", opts.createPages && "sayfa + menü"].filter(Boolean).join(", ");
    if (!(await confirmDialog({
      title: "Mağaza kurulsun mu?",
      text: `"${bp.plan.storeName}" planı, ${site?.name} (${site?.storeUrl}) sitesine CANLI olarak uygulanacak: ${jobs}. Site içeriği değişecek. Devam edilsin mi?`,
      confirmText: "Evet, kur",
    }))) return;

    setBuilding(true);
    setSteps(null);
    try {
      const merged: StoreBlueprint = { ...bp, company: { ...bp.company, ...company, legalName: company.legalName || bp.plan.storeName, phone: company.phone || undefined, address: company.address || undefined, city: company.city || undefined } };
      const r = await buildStore(channelId, merged, opts);
      setSteps(r.steps);
      if (r.ok) toast.success("Mağaza kuruldu 🎉"); else toast.error(r.error ?? "Kurulumda hata oluştu.");
    } catch { toast.error("Kurulum başarısız — bağlantı hatası."); }
    finally { setBuilding(false); }
  };

  return (
    <div className="space-y-5">
      {/* 1) Prompt */}
      <div className="rounded-xl border bg-card p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-primary" /> Niş / İstek</div>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
          placeholder="ör. Doğal & organik cilt bakımı ürünleri satan, sıcak ve güven veren bir mağaza"
          className="w-full resize-y rounded-lg border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Input value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="Mağaza adı (opsiyonel — AI önerir)" className="max-w-xs" />
          <Button onClick={runPlan} disabled={planning}>{planning ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} Plan Oluştur</Button>
        </div>
      </div>

      {/* 2) Blueprint önizleme */}
      {bp && (
        <div className="space-y-5">
          <div className="rounded-xl border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold"><Store className="size-4 text-primary" /> {bp.plan.storeName}</div>
              <Button variant="ghost" size="sm" onClick={runPlan} disabled={planning}>{planning ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yeniden Planla</Button>
            </div>
            <p className="text-sm text-muted-foreground">{bp.plan.tagline}</p>

            {/* Tasarım */}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {([["Vurgu", bp.design.accent], ["Birincil", bp.design.primary], ["Arka Plan", bp.design.bg], ["Metin", bp.design.text]] as const).map(([lbl, c]) => (
                <div key={lbl} className="flex items-center gap-1.5 text-xs">
                  <span className="size-6 rounded-md border" style={{ backgroundColor: c }} />
                  <span className="text-muted-foreground">{lbl} <span className="font-mono">{c}</span></span>
                </div>
              ))}
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{bp.design.headingFont} / {bp.design.bodyFont}</span>
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">{bp.design.template}</span>
            </div>

            {/* İçerik özeti */}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Preview title="Hero"><strong>{bp.plan.hero.heading}</strong><br /><span className="text-muted-foreground">{bp.plan.hero.sub}</span></Preview>
              <Preview title="Avantajlar">{bp.plan.usps.map((u) => u.title).join(" · ")}</Preview>
              <Preview title="Ürün Blokları">{bp.plan.productBlocks.map((b) => b.heading).join(" · ") || "—"}</Preview>
              <Preview title="Ürün Seçimi">
                {bp.productSelection.categories.length ? `Kategori: ${bp.productSelection.categories.join(", ")}` : "Kategori kısıtı yok"} · Hedef: {bp.productSelection.targetCount} ürün
              </Preview>
            </div>
            <div className="mt-3 text-xs text-muted-foreground">
              Oluşturulacak sayfalar: Ana Sayfa · Mağaza · Hakkımızda · İletişim · Mesafeli Satış · Ön Bilgilendirme · KVKK/Gizlilik · İade{bp.plan.faq?.length ? ` · SSS (${bp.plan.faq.length})` : ""}
            </div>
          </div>

          {/* 3) Şirket bilgileri */}
          <div className="rounded-xl border bg-card p-4">
            <div className="mb-3 text-sm font-semibold">Şirket / İletişim Bilgileri <span className="font-normal text-muted-foreground">(yasal sayfalarda kullanılır)</span></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Ünvan"><Input value={company.legalName} onChange={(e) => setCompany({ ...company, legalName: e.target.value })} placeholder={bp.plan.storeName} /></Field>
              <Field label="E-posta *"><Input type="email" value={company.email} onChange={(e) => setCompany({ ...company, email: e.target.value })} placeholder="destek@site.com" /></Field>
              <Field label="Telefon"><Input value={company.phone} onChange={(e) => setCompany({ ...company, phone: e.target.value })} placeholder="0212 000 00 00" /></Field>
              <Field label="Şehir"><Input value={company.city} onChange={(e) => setCompany({ ...company, city: e.target.value })} placeholder="İstanbul" /></Field>
              <Field label="Adres" full><Input value={company.address} onChange={(e) => setCompany({ ...company, address: e.target.value })} placeholder="Mahalle, cadde, no" /></Field>
            </div>
          </div>

          {/* 4) Hedef + seçenekler + kur */}
          <div className="rounded-xl border bg-card p-4">
            <div className="mb-3 text-sm font-semibold">Kurulum</div>
            <Field label="Hedef Site">
              <SearchSelect value={channelId} onChange={setChannelId} allLabel="— Site seçin —" placeholder="WooCommerce sitesi"
                options={channels.map((c) => ({ value: c.id, label: `${c.name}${c.pluginInstalled ? "" : " (eklenti yok)"}` }))} />
            </Field>
            {selChannel && !selChannel.appPassword && (
              <div className="mt-2 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-2 text-xs">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
                Bu site ck/cs (WooCommerce API) ile bağlı. Kurucu özel REST uçlarını yalnız <strong>Application Password</strong> ile çalıştırabilir — siteyi App Password yöntemiyle yeniden bağlayın.
              </div>
            )}
            {selChannel && selChannel.appPassword && !selChannel.pluginInstalled && (
              <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-2 text-xs">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                Bu sitede Velocity Storefront eklentisi tespit edilmedi. Kuruluma başlamadan eklentiyi kurup Site {">"} Tasarım sekmesinden algılatın.
              </div>
            )}

            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <Toggle label="Stack kur (Elementor + ProElements + Astra)" checked={opts.provision} onChange={(v) => setOpts({ ...opts, provision: v })} />
              <Toggle label="Mağaza ayarları (TR + kargo)" checked={opts.setupStore} onChange={(v) => setOpts({ ...opts, setupStore: v })} />
              <Toggle label="Havuzdan ürünleri yayınla" checked={opts.publishProducts} onChange={(v) => setOpts({ ...opts, publishProducts: v })} />
              <Toggle label="Sayfalar + menü oluştur" checked={opts.createPages} onChange={(v) => setOpts({ ...opts, createPages: v })} />
            </div>

            <div className="mt-4">
              <Button onClick={runBuild} disabled={building || !channelId}>{building ? <Loader2 className="size-4 animate-spin" /> : <Rocket className="size-4" />} Mağazayı Kur</Button>
            </div>
          </div>

          {/* 5) İlerleme */}
          {steps && (
            <div className="rounded-xl border bg-card p-4">
              <div className="mb-3 text-sm font-semibold">Kurulum İlerlemesi</div>
              <ul className="space-y-1.5">
                {steps.map((s, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm">
                    {s.ok ? <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <X className="mt-0.5 size-4 shrink-0 text-destructive" />}
                    <span>{s.step}{s.detail ? <span className="text-muted-foreground"> — {s.detail}</span> : null}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Preview({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-muted/20 p-3 text-sm">
      <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</div>
      <div>{children}</div>
    </div>
  );
}
function Field({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) {
  return <div className={`space-y-1.5 ${full ? "sm:col-span-2" : ""}`}><Label>{label}</Label>{children}</div>;
}
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-sm">
      <Switch checked={checked} onCheckedChange={onChange} /> {label}
    </label>
  );
}
