"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Check, X, Rocket, ExternalLink, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { confirmDialog } from "@/lib/confirm";
import { runDemoBuildPhase, resetStore, getStoreBlueprint } from "./actions";
import { Input } from "@/components/ui/input";
import type { BuildStep, BuildPhase, StoreCompany } from "@/lib/storefront/types";

type Channel = { id: string; name: string; storeUrl: string; pluginInstalled: boolean; appPassword: boolean };

const PHASES: BuildPhase[] = ["provision", "store", "products", "legal", "pages", "menus"];
const PHASE_LABEL: Record<BuildPhase, string> = {
  provision: "Stack kurulumu", store: "Mağaza ayarları", products: "Ürünler + kategoriler",
  legal: "Yasal + kurumsal sayfalar", pages: "Ana sayfa + katalog", menus: "Menüler",
};

/**
 * Demo Kurulum — AI'ya HİÇ istek atmadan seçili siteye sabit bir şablon kurar. Demoyu tekrar tekrar
 * denerken AI kredisi yakılmasın diye. Sihirbazın faz-koşucusunu birebir izler (nginx timeout'a karşı
 * her faz ayrı istek); blueprint ve seçenekler sunucuda sabit (runDemoBuildPhase → demoBlueprint()).
 */
export function DemoInstaller({ channels }: { channels: Channel[] }) {
  // Yalnız App Password'lu siteler (özel velocity/v1 uçları manage_options ister → ck/cs çalışmaz).
  const usable = React.useMemo(() => channels.filter((c) => c.appPassword), [channels]);
  const [channelId, setChannelId] = React.useState("");
  const [reset, setReset] = React.useState(false);
  const [building, setBuilding] = React.useState(false);
  const [steps, setSteps] = React.useState<BuildStep[] | null>(null);

  // Demo da CANLI siteye kurulur → Google Merchant "yanlış beyan" gereği GERÇEK firma bilgisi zorunlu (sahte demo kimliği yok).
  const [company, setCompany] = React.useState<StoreCompany>({ legalName: "", email: "", phone: "", address: "", city: "" });
  const uC = (p: Partial<StoreCompany>) => setCompany((c) => ({ ...c, ...p }));
  React.useEffect(() => {
    if (!channelId) return;
    void getStoreBlueprint(channelId).then((r) => { if (r.ok && r.blueprint?.company) setCompany((c) => ({ ...c, ...r.blueprint!.company })); }).catch(() => {});
  }, [channelId]);
  const sel = usable.find((c) => c.id === channelId);
  const pluginReady = !!sel?.pluginInstalled;

  async function install() {
    if (!channelId) { toast.error("Önce bir site seçin."); return; }
    if (!pluginReady) { toast.error("Seçili sitede Velocity eklentisi kurulu değil."); return; }
    if (!company.legalName.trim() || !company.email.trim() || !(company.phone ?? "").trim() || !(company.address ?? "").trim() || !(company.city ?? "").trim()) {
      toast.error("Firma ünvanı, adres, şehir, telefon ve e-posta zorunlu (Google Merchant gerçek işletme bilgisi ister)."); return;
    }
    if (!(await confirmDialog({ title: "Demo kurulsun mu?", text: `Demo mağaza ${sel?.storeUrl ?? "seçili site"} sitesine CANLI uygulanacak${reset ? "; önce kurucunun sayfaları çöpe taşınacak ve menüleri silinecek (ürünlere dokunulmaz)" : ""}. Devam?`, confirmText: "Evet, kur" }))) return;
    setBuilding(true);
    setSteps([]);
    let hadError = false; // en az bir adım/faz başarısızsa true → sahte "başarılı" toast'ı önle

    if (reset) {
      const rr = await resetStore(channelId).catch(() => ({ ok: false }) as Awaited<ReturnType<typeof resetStore>>);
      if (!rr.ok) hadError = true;
      setSteps((prev) => [...(prev ?? []), {
        step: "Önceki kurulum sıfırlandı",
        ok: rr.ok,
        detail: rr.ok ? `${rr.pages ?? 0} sayfa, ${rr.menus ?? 0} menü, ${rr.products ?? 0} ürün kaldırıldı${rr.productsFailed ? ` (${rr.productsFailed} ürün kaldırılamadı)` : ""}` : rr.error,
      }]);
    }

    for (const ph of PHASES) {
      try {
        const r = await runDemoBuildPhase(channelId, ph, company);
        if (!r.ok || r.steps.some((st) => !st.ok)) hadError = true;
        if (r.steps.length) setSteps((prev) => [...(prev ?? []), ...r.steps.map((st) => ({ ...st, phase: ph }))]);
      } catch {
        hadError = true;
        setSteps((prev) => [...(prev ?? []), {
          step: `${PHASE_LABEL[ph]} fazı`, ok: false, phase: ph,
          detail: "İstek zaman aşımı — tekrar deneyebilirsiniz.",
        }]);
      }
    }

    setBuilding(false);
    if (hadError) toast.error("Demo kurulumu tamamlandı, bazı adımlar başarısız — listeye bakın.");
    else toast.success("Demo kurulumu tamamlandı 🎉");
  }


  return (
    <div className="mb-6 rounded-xl border border-amber-300/60 bg-amber-50/50 p-4 dark:border-amber-500/30 dark:bg-amber-950/20">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
          <Zap className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">Demo Kurulum <span className="font-normal text-muted-foreground">— AI'sız, hızlı</span></h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Seçili siteye <strong>hazır bir şablon</strong> kurar: tema + ana sayfa + katalog + yasal sayfalar + menüler.
            Yapay zekâya istek atmaz (kredi tüketmez) — demoyu istediğiniz kadar tekrarlayın.
          </p>

          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div className="min-w-[240px] flex-1">
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Hedef site</label>
              <SearchSelect
                value={channelId}
                onChange={setChannelId}
                allLabel="— Site seçin —"
                placeholder="WooCommerce sitesi"
                options={[...usable]
                  .sort((a, b) => Number(b.pluginInstalled) - Number(a.pluginInstalled))
                  .map((c) => ({ value: c.id, label: `${c.pluginInstalled ? "✓ " : "⚠ "}${c.name}${!c.pluginInstalled ? " · eklenti yok" : ""}` }))}
              />
            </div>
            <label className="flex items-center gap-2 pb-2 text-xs">
              <Switch checked={reset} onCheckedChange={setReset} />
              <span>Önce mevcut kurulumu sıfırla (sayfalar çöpe, ürünlere dokunulmaz)</span>
            </label>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <Input placeholder="Firma ünvanı (gerçek)" value={company.legalName} onChange={(e) => uC({ legalName: e.target.value })} />
            <Input placeholder="E-posta" type="email" value={company.email} onChange={(e) => uC({ email: e.target.value })} />
            <Input placeholder="Telefon" value={company.phone ?? ""} onChange={(e) => uC({ phone: e.target.value })} />
            <Input className="sm:col-span-2" placeholder="Açık adres" value={company.address ?? ""} onChange={(e) => uC({ address: e.target.value })} />
            <Input placeholder="Şehir" value={company.city ?? ""} onChange={(e) => uC({ city: e.target.value })} />
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <Button onClick={install} disabled={building || !channelId || !pluginReady}>
              {building ? <Loader2 className="size-4 animate-spin" /> : <Rocket className="size-4" />} Demoyu Kur
            </Button>
          </div>

          {usable.length === 0 && (
            <p className="mt-2 text-xs text-destructive">Application Password ile bağlı site yok — demo kurulumu için gerekli.</p>
          )}
          {sel && !pluginReady && (
            <p className="mt-2 text-xs text-destructive">Seçili sitede Velocity eklentisi kurulu/etkin değil — önce eklentiyi kurun.</p>
          )}

          {steps && steps.length > 0 && (
            <div className="mt-4 rounded-lg border bg-background p-3">
              <ul className="space-y-1.5">
                {steps.map((s, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm">
                    {s.ok ? <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <X className="mt-0.5 size-4 shrink-0 text-destructive" />}
                    <span>{s.step}{s.detail ? <span className="text-muted-foreground"> — {s.detail}</span> : null}</span>
                  </li>
                ))}
              </ul>
              {building && <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Kurulum sürüyor…</div>}
              {!building && !!steps?.length && sel && (
                <a href={sel.storeUrl} target="_blank" rel="noopener" className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
                  <ExternalLink className="size-4" /> Siteyi Görüntüle
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
